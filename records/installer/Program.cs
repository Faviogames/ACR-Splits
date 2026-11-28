using System.Diagnostics;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;

internal static class Program
{
    const string ReleaseVersion = "0.8.6", Repo = "Faviogames/ACR-Splits";
    static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ACRSplits");
    static readonly JsonSerializerOptions Json = new() { WriteIndented = true };
    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        try
        {
            if (args.Length == 2 && args[0] == "--self-test") { SelfTest(Path.GetFullPath(args[1])); return; }
            if (args.Length == 2 && args[0] == "--replace")
            {
                if (!int.TryParse(args[1], out var pid)) throw new IOException("Invalid update process");
                try { using var previous = Process.GetProcessById(pid); if (!previous.WaitForExit(30000)) throw new IOException("Close the running app before updating."); } catch (ArgumentException) { }
            }
            using var mutex = new Mutex(true, @"Local\ACR_SPLITS_LAUNCHER", out var first);
            if (!first) return;
            Directory.CreateDirectory(Home);
            var versionFile = Path.Combine(Home, "current.txt");
            var version = File.Exists(versionFile) ? File.ReadAllText(versionFile).Trim() : "0.0.0";
            if (!Version.TryParse(version, out var installed)) throw new IOException("Invalid installed version");
            if (installed < Version.Parse(ReleaseVersion))
            {
                Install(Home);
                version = ReleaseVersion;
                File.WriteAllText(versionFile + ".tmp", version);
                File.Move(versionFile + ".tmp", versionFile, true);
            }
            var launcher = Path.Combine(Home, "ACR LAPS ONLINE.exe");
            if (!string.Equals(Environment.ProcessPath, launcher, StringComparison.OrdinalIgnoreCase) && installed <= Version.Parse(ReleaseVersion))
                File.Copy(Environment.ProcessPath!, launcher, true);
            Shortcut(launcher);
            if (CheckUpdate(version).GetAwaiter().GetResult()) return;
            var folder = Path.Combine(Home, "versions", version);
            var executable = Path.Combine(folder, "ACR LAPS ONLINE.exe");
            if (!File.Exists(executable)) executable = Path.Combine(folder, "ACR MOD RECORDS.exe");
            var start = new ProcessStartInfo(executable) { WorkingDirectory = folder, UseShellExecute = false };
            start.Environment["ACR_RECORDS_DATA"] = Path.Combine(Home, "data");
            using var app = Process.Start(start) ?? throw new IOException("Could not start ACR LAPS ONLINE.");
            app.WaitForExit();
        }
        catch (Exception error) { MessageBox.Show(error.Message, "ACR LAPS ONLINE", MessageBoxButtons.OK, MessageBoxIcon.Error); }
    }
    static void Install(string root)
    {
        var target = Path.Combine(root, "versions", ReleaseVersion);
        if (Directory.Exists(target)) return;
        var staging = Path.Combine(root, "versions", ".staging-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(staging);
        try
        {
            using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip") ?? throw new IOException("Missing application payload");
            using var zip = new ZipArchive(stream);
            foreach (var entry in zip.Entries)
            {
                var name = entry.FullName.Replace('\\', '/');
                var destination = SafeDestination(staging, name);
                if (name.EndsWith('/')) { Directory.CreateDirectory(destination); continue; }
                Directory.CreateDirectory(Path.GetDirectoryName(destination)!);
                entry.ExtractToFile(destination, false);
            }
            foreach (var file in new[] { "ACR LAPS ONLINE.exe", "python/python.exe", "records/app.py", "records/stages.json", "records/ui/index.html" })
                if (!File.Exists(Path.Combine(staging, file))) throw new IOException("Incomplete application payload: " + file);
            var apps = Directory.GetFiles(staging, "*.exe");
            if (apps.Length != 1 || Path.GetFileName(apps[0]) != "ACR LAPS ONLINE.exe"
                || Directory.GetFiles(staging, "ACR MOD RECORDS.*").Length != 0)
                throw new IOException("Application payload must contain a single current executable");
            Directory.Move(staging, target);
        }
        finally { if (Directory.Exists(staging)) Directory.Delete(staging, true); }
    }
    static string SafeDestination(string staging, string name)
    {
        name = name.Replace('\\', '/');
        if (name.StartsWith('/') || name.Split('/').Any(part => part is ".." or ".") || name.Contains(':')) throw new IOException("Unsafe archive path");
        var destination = Path.GetFullPath(Path.Combine(staging, name));
        if (!destination.StartsWith(staging + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new IOException("Unsafe archive path");
        return destination;
    }
    static async Task<bool> CheckUpdate(string current)
    {
        // shortcut: trust the fixed GitHub repository and GitHub's SHA-256 asset digest; add publisher signing before wider distribution.
        try
        {
            using var client = new HttpClient();
            client.DefaultRequestHeaders.UserAgent.ParseAdd("ACR-Splits/" + ReleaseVersion);
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(6));
            using var response = await client.GetAsync("https://api.github.com/repos/" + Repo + "/releases/latest", timeout.Token);
            response.EnsureSuccessStatusCode();
            using var release = JsonDocument.Parse(await response.Content.ReadAsStringAsync(timeout.Token));
            var root = release.RootElement;
            if (!Version.TryParse(root.GetProperty("tag_name").GetString()?.TrimStart('v'), out var next) || next <= Version.Parse(current)) return false;
            var asset = root.GetProperty("assets").EnumerateArray().Single(a => a.GetProperty("name").GetString() == "ACR-Splits-Setup.exe");
            var digest = asset.GetProperty("digest").GetString();
            if (digest is null || !digest.StartsWith("sha256:") || digest.Length != 71) throw new IOException("Update has no SHA-256 digest");
            var uri = new Uri(asset.GetProperty("browser_download_url").GetString()!);
            if (uri.Scheme != "https" || uri.Host != "github.com" || !uri.AbsolutePath.StartsWith("/" + Repo + "/releases/download/", StringComparison.Ordinal)) throw new IOException("Unexpected update source");
            var size = asset.GetProperty("size").GetInt64();
            if (size <= 0 || size > 300 * 1024 * 1024) throw new IOException("Invalid update size");
            var folder = Path.Combine(Home, "updates"); Directory.CreateDirectory(folder);
            var download = Path.Combine(folder, "setup-" + next + ".exe");
            using var downloadTimeout = new CancellationTokenSource(TimeSpan.FromMinutes(5));
            using var content = await client.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, downloadTimeout.Token);
            content.EnsureSuccessStatusCode();
            await using (var output = new FileStream(download + ".part", FileMode.Create, FileAccess.Write))
            {
                await using var input = await content.Content.ReadAsStreamAsync(downloadTimeout.Token);
                var buffer = new byte[65536]; long total = 0; int read;
                while ((read = await input.ReadAsync(buffer, downloadTimeout.Token)) > 0) { total += read; if (total > size) throw new IOException("Update exceeds expected size"); await output.WriteAsync(buffer.AsMemory(0, read), downloadTimeout.Token); }
                if (total != size) throw new IOException("Incomplete update");
            }
            await using (var input = File.OpenRead(download + ".part"))
                if (!Convert.ToHexString(await SHA256.HashDataAsync(input)).Equals(digest[7..], StringComparison.OrdinalIgnoreCase)) throw new IOException("Update checksum mismatch");
            File.Move(download + ".part", download, true);
            var start = new ProcessStartInfo(download) { UseShellExecute = false, CreateNoWindow = true };
            start.ArgumentList.Add("--replace"); start.ArgumentList.Add(Environment.ProcessId.ToString());
            Process.Start(start); return true;
        }
        catch (Exception error)
        {
            File.WriteAllText(Path.Combine(Home, "update.log"), DateTime.UtcNow.ToString("O") + " " + error.Message);
            return false;
        }
    }
    static void Shortcut(string launcher, string? programs = null)
    {
        programs ??= Environment.GetFolderPath(Environment.SpecialFolder.Programs);
        var link = Path.Combine(programs, "ACR LAPS ONLINE.lnk");
        var legacy = new[] { "ACR Splits.lnk", "ACR MOD RECORDS.lnk" }.Select(name => Path.Combine(programs, name)).ToArray();
        if (!File.Exists(link))
        {
            var previous = legacy.FirstOrDefault(File.Exists);
            if (previous is not null) File.Move(previous, link);
        }
        var shellType = Type.GetTypeFromProgID("WScript.Shell");
        if (shellType is null) return;
        dynamic shell = Activator.CreateInstance(shellType)!;
        // Existing legacy shortcuts are retargeted; new installs receive only the current name.
        foreach (var path in new[] { link }.Concat(legacy.Where(File.Exists)))
        {
            dynamic shortcut = shell.CreateShortcut(path);
            shortcut.TargetPath = launcher; shortcut.WorkingDirectory = Path.GetDirectoryName(launcher)!;
            shortcut.IconLocation = launcher + ",0"; shortcut.Description = "ACR LAPS ONLINE — FOR YOUR MODS"; shortcut.Save();
        }
    }
    static void SelfTest(string report)
    {
        var root = Path.Combine(Path.GetTempPath(), "acr-splits-install-test-" + Guid.NewGuid().ToString("N"));
        try
        {
            Directory.CreateDirectory(Path.Combine(root, "data"));
            foreach (var bad in new[] { "../escape", "a/../../escape", "C:/escape", "/escape", "a\\..\\escape" })
            {
                try { SafeDestination(root, bad); throw new Exception("Unsafe archive accepted"); } catch (IOException) { }
            }
            var saved = Path.Combine(root, "data", "session-test.txt"); File.WriteAllText(saved, "preserved");
            Install(root); Install(root);
            if (File.ReadAllText(saved) != "preserved") throw new IOException("Data lost");
            var folder = Path.Combine(root, "versions", ReleaseVersion);
            if (Directory.GetFiles(folder, "*.exe").Length != 1 || Directory.GetFiles(folder, "ACR MOD RECORDS.*").Length != 0)
                throw new IOException("Duplicate or stale application files installed");
            var programs = Path.Combine(root, "test-shortcuts"); Directory.CreateDirectory(programs);
            var native = Path.Combine(folder, "ACR LAPS ONLINE.exe");
            var shellType = Type.GetTypeFromProgID("WScript.Shell") ?? throw new IOException("Shortcut support unavailable");
            dynamic shell = Activator.CreateInstance(shellType)!;
            foreach (var name in new[] { "ACR Splits.lnk", "ACR MOD RECORDS.lnk" })
            {
                dynamic oldShortcut = shell.CreateShortcut(Path.Combine(programs, name));
                oldShortcut.TargetPath = Path.Combine(folder, "ACR MOD RECORDS.exe"); oldShortcut.Save();
            }
            Shortcut(native, programs);
            foreach (var link in Directory.GetFiles(programs, "*.lnk"))
            {
                dynamic migrated = shell.CreateShortcut(link);
                if (!string.Equals((string)migrated.TargetPath, native, StringComparison.OrdinalIgnoreCase))
                    throw new IOException("Legacy shortcut still targets the removed executable");
            }
            var start = new ProcessStartInfo(Path.Combine(folder, "python", "python.exe")) { WorkingDirectory = folder, UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
            start.ArgumentList.Add("-c"); start.ArgumentList.Add("import ssl,ctypes; from records.app import stage_catalog; c=stage_catalog(); assert len(c)==29; assert {'wrcgkess2full','sandochlbiofull','sandochlbiorevfull','wrcgptss3full','acrxsthi04fullforward'} <= c.keys(); print('PASS standalone Python, TLS, Windows bindings and 29-stage catalogue')");
            using var python = Process.Start(start)!; var output = python.StandardOutput.ReadToEnd(); var errors = python.StandardError.ReadToEnd(); python.WaitForExit();
            if (python.ExitCode != 0) throw new IOException(errors);
            File.WriteAllText(report, JsonSerializer.Serialize(new { result = "PASS", version = ReleaseVersion, checks = new[] { "isolated extraction", "idempotent installation", "existing session preserved", "one application executable", "no legacy build files", "legacy shortcuts migrated", output.Trim() } }, Json));
        }
        catch (Exception error) { File.WriteAllText(report, JsonSerializer.Serialize(new { result = "FAIL", error = error.ToString() }, Json)); }
        finally { if (Directory.Exists(root)) Directory.Delete(root, true); }
    }
}

