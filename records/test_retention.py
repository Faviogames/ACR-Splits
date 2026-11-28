"""Private fixtures: retention deletes local pairs, never online results or unrelated data."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from records import app

CATALOG = {'fixture': {'name': 'Fixture', 'country': 'Test', 'slug': 'fixture'}}


def add(folder, index, **overrides):
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f'run-{index:03}.json'
    row = dict(official_time_ms=1000, raw_time_ms=1000, penalty_ms=0,
               trace_file=path.with_suffix('.jsonl').name, stage_game_id='fixture',
               identity=['Car', 'Stage', 'Player'], started_utc=f'2026-11-28T00:{index:02}:00Z',
               capture_status='closed', start_observed=True, save_evidence={'result_id': str(index)})
    row.update(overrides)
    path.write_text(json.dumps(row), encoding='utf-8')
    path.with_suffix('.jsonl').write_text('{"sample":true}\n', encoding='utf-8')
    return path


class RetentionTests(unittest.TestCase):
    def test_threshold_and_repeat(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            for i in range(19): add(folder, i)
            legacy = folder / 'run-000.json'
            row = json.loads(legacy.read_text())
            row.pop('capture_status')
            legacy.write_text(json.dumps(row), encoding='utf-8')
            self.assertEqual(len(app.history(CATALOG, [folder], cleanup=True)), 19)
            add(folder, 19)
            self.assertEqual([row['id'] for row in app.history(CATALOG, [folder], cleanup=True)], [str(i) for i in range(19, 9, -1)])
            self.assertEqual(len(list(folder.glob('*.jsonl'))), 10)
            self.assertEqual(len(app.history(CATALOG, [folder], cleanup=True)), 10)
            for i in range(20, 30): add(folder, i)
            self.assertEqual([row['id'] for row in app.history(CATALOG, [folder], cleanup=True)], [str(i) for i in range(29, 19, -1)])
            self.assertEqual(len(list(folder.glob('*.jsonl'))), 10)

    def test_nested_duplicates_and_unrelated_files(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp) / 'captures'
            nested = folder / 'legacy'
            for i in range(23): add(folder if i % 2 else nested, i)
            duplicate = add(folder, 0)
            active = add(folder, 40, official_time_ms=None, capture_status='recording')
            unknown = add(folder, 41, stage_game_id='unknown')
            (folder / 'bad.json').write_text('{broken', encoding='utf-8')
            (folder / 'settings.json').write_text('{"language":"en"}', encoding='utf-8')
            rows = app.history(CATALOG, [folder, nested], cleanup=True)
            self.assertEqual([row['id'] for row in rows], [str(i) for i in range(22, 12, -1)])
            self.assertFalse(duplicate.exists())
            self.assertFalse(duplicate.with_suffix('.jsonl').exists())
            for path in (active, unknown, folder / 'settings.json', folder / 'bad.json'):
                self.assertTrue(path.exists())
            self.assertTrue(active.with_suffix('.jsonl').exists())

    def test_external_path_and_locked_trace_are_not_deleted(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp) / 'captures'
            for i in range(20): add(folder, i)
            outside = Path(temp) / 'outside.jsonl'
            outside.write_text('keep', encoding='utf-8')
            unsafe = add(folder, 0, trace_file='../outside.jsonl')
            original = Path.unlink
            def unlink(path, *args, **kwargs):
                if path.name == 'run-001.jsonl': raise PermissionError('fixture locked')
                return original(path, *args, **kwargs)
            with patch.object(Path, 'unlink', unlink):
                self.assertEqual(len(app.history(CATALOG, [folder], cleanup=True)), 12)
            self.assertEqual(outside.read_text(), 'keep')
            self.assertTrue(unsafe.exists())
            self.assertTrue((folder / 'run-001.json').exists())

    def test_startup_and_upload_during_cleanup(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            data = root / 'data'
            folder = data / 'captures'
            for i in range(19): add(folder, i)
            with patch.object(app, 'ROOT', root), patch.object(app, 'stage_catalog', return_value=CATALOG):
                engine = app.Engine(data, monitor=True)
                self.assertEqual(len(engine.items), 19)
                def publish(payload):
                    add(folder, 19)
                    with engine.lock: engine.refresh_history(cleanup=True)
                    return {'status': 'accepted'}
                engine.online.publish = publish
                with patch.object(app, 'publication_payload', return_value={}):
                    self.assertEqual(engine.publish('0')['status'], 'accepted')
                self.assertFalse((folder / 'run-000.json').exists())
                self.assertEqual(len(engine.items), 10)
                for i in range(20, 30): add(folder, i)
                restarted = app.Engine(data, monitor=True)
                self.assertEqual(len(restarted.items), 10)
                self.assertEqual(restarted.items[0]['id'], '29')


if __name__ == '__main__': unittest.main()
