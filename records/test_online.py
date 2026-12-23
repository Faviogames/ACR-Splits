"""Pruebas sin red ni cuentas reales."""
import hashlib
import base64
import tempfile
import json
import records.online as online_module
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from records.online import Online, protect, SUPABASE, publication_payload


def main():
    raw = b'fixture-session-never-uploaded'
    encrypted = protect(raw)
    assert raw not in encrypted
    assert protect(encrypted, decrypt=True) == raw
    with tempfile.TemporaryDirectory() as directory:
        client = Online(Path(directory))
        client.key = 'sb_publishable_fixture'
        url = client.start('http://127.0.0.1:54321')
        query = parse_qs(urlsplit(url).query)
        assert url.startswith(SUPABASE + '/auth/v1/authorize?')
        assert query['provider'] == ['discord']
        nonce, verifier, _ = client.pending
        expected = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
        assert query['code_challenge'] == [expected]
        assert verifier not in url
        try:
            client.callback('wrong-nonce', 'code')
        except ValueError:
            pass
        else:
            raise AssertionError('Callback ajeno aceptado')
        client.save({'access_token':'fixture-a','refresh_token':'fixture-r','expires_in':3600,
                     'provider_token':'must-not-be-stored','user':{'id':'driver-a','identities':[{'provider':'discord'}],
                     'user_metadata':{'preferred_username':'Piloto prueba'}}})
        assert 'provider_token' not in client.session
        assert Online(Path(directory)).status()['name'] == 'Piloto prueba'
        assert client.access_token() == 'fixture-a'
        previous_request = online_module.request_json
        calls = []
        def profile_request(url, data=None, headers=None):
            calls.append((url, data))
            return {'name':'Piloto Permanente','name_chosen':True}
        try:
            online_module.request_json = profile_request
            assert client.account('Piloto Permanente')['name_chosen']
            assert client.status()['name'] == 'Piloto Permanente'
            assert client.account()['name'] == 'Piloto Permanente'
            assert calls[0][1] == {'name':'Piloto Permanente'} and calls[1][1] is None
        finally:
            online_module.request_json = previous_request
        event = '00000000-0000-4000-8000-000000000001'
        def competition_request(url, data=None, headers=None):
            assert url == online_module.SITE + '/api/championships'
            assert headers == {'Authorization': 'Bearer fixture-a'}
            if data is None:
                return {'events': [{'id': event, 'invite': 'private', 'entries': []}]}
            assert data == {'op': 'ready', 'event': event, 'ready': True}
            return {'roster': []}
        try:
            online_module.request_json = competition_request
            row = client.championships()['events'][0]
            assert row['id'] == event and 'invite' not in row and 'entries' not in row
            assert client.lobby(dict(op='ready', event=event, ready=True, pilot='other', administrator=True)) == {'roster': []}
            for invalid in [dict(op='approve', event=event), dict(op='presence', event='bad'),
                            dict(op='ready', event=event, ready=1)]:
                try:
                    client.lobby(invalid)
                except ValueError:
                    continue
                raise AssertionError('Invalid lobby operation accepted')
        finally:
            online_module.request_json = previous_request
        enabled = False
        def score_request(url, data=None, headers=None):
            if data is None:
                assert url == online_module.SITE + '/api/championships?ready=1' and not headers
                return {'ready': True, 'rally_protocol': 1 if enabled else None}
            assert enabled and url == online_module.SITE + '/api/championships'
            assert headers == {'Authorization': 'Bearer fixture-a'}
            assert data == {'op':'rally','event':event,'action':'route','version':1}
            return {'event':event}
        try:
            online_module.request_json = score_request
            assert client.scoring() == {'ready':True, 'scoring':False}
            for enabled, who in [(False, 'driver-a'), (True, 'driver-b')]:
                try:
                    client.rally('discord-' + who, event, 'route')
                except ValueError:
                    continue
                raise AssertionError('Missing scoring protocol or wrong account accepted')
            assert client.rally('discord-driver-a', event, 'route')['event'] == event
        finally:
            online_module.request_json = previous_request
        client.logout()
        assert not client.path.exists() and not client.status()['signed_in']
        path = Path(directory) / 'attempt.json'
        attempt = {'start_observed': True, 'capture_status':'closed','trace_file':'attempt.jsonl',
                   'stage_game_id':'WrcgGrSS3Full','raw_time_ms':10000,'penalty_ms':33000,
                   'save_evidence':{'result_id':'a'*64,'car_game_id':'TestCar'}}
        path.write_text(json.dumps(attempt))
        samples=[{'elapsed_s':i/5,'clock_ms':i*200,'distance_m':i*2,'xyz_m':[i*2,0,0],
                  'speed_kmh':36,'player':'private-name','graphics_base64':'private-debug'} for i in range(51)]
        (Path(directory)/'attempt.jsonl').write_text('\n'.join(json.dumps(sample) for sample in samples))
        payload = publication_payload(path)
        assert len(payload['points']) == 11 and payload['points'][-1][1] == 10000
        assert 'private' not in json.dumps(payload) and payload['penalty_ms'] == 33000
        attempt['start_observed'] = None
        path.write_text(json.dumps(attempt))
        try:
            publication_payload(path)
        except ValueError:
            pass
        else:
            raise AssertionError('Captura histórica sin inicio habilitada')
    print('PASS: DPAPI, PKCE, callback ajeno, sesión persistente y cierre local')
