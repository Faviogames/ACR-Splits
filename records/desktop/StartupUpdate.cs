using System.Diagnostics;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;

// Uses the app's existing runtime; the installer no longer ships a second runtime.
internal static class StartupUpdate
{
    const string Repo = "Faviogames/ACR-Splits";
    internal static readonly Version Current = Assembly.GetExecutingAssembly().GetName().Version!;
    internal static string? InstallRoot(string? directory = null)
    {
        var folder = new DirectoryInfo(directory ?? AppContext.BaseDirectory);
        if (folder.Parent?.Name != "versions" || folder.Parent.Parent is not { } root) return null;
        return File.Exists(Path.Combine(root.FullName, "current.txt")) ? root.FullName : null;
    }
    internal static string DataDirectory => Environment.GetEnvironmentVariable("ACR_RECORDS_DATA")
        ?? (InstallRoot() is { } root ? Path.Combine(root, "data") : Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "app-data")));

    internal static bool RedirectToCurrent()
    {
        var root = InstallRoot();
        if (root is null) return false;
        try
        {
            var text = File.ReadAllText(Path.Combine(root, "current.txt")).Trim();
            if (!Version.TryParse(text, out var selected) || selected <= Current) return false;
            var target = Path.Combine(root, "versions", selected.ToString(3), "ACR LAPS ONLINE.exe");
            if (!File.Exists(target)) return false;
            var start = new ProcessStartInfo(target) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(target)! };
            start.Environment["ACR_RECORDS_DATA"] = DataDirectory;
            return Process.Start(start) is not null;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or ArgumentException) { return false; }
    }

    internal sealed record Release(Version Version, Uri Url, string Digest, long Size);
    internal static Release? ParseRelease(JsonElement root, Version current)
    {
        if (root.GetProperty("draft").GetBoolean() || root.GetProperty("prerelease").GetBoolean()) return null;
        var tag = root.GetProperty("tag_name").GetString() ?? "";
        if (!Regex.IsMatch(tag, @"^v\d+\.\d+\.\d+$") || !Version.TryParse(tag[1..], out var next) || next <= current) return null;
        var asset = root.GetProperty("assets").EnumerateArray().Single(a => a.GetProperty("name").GetString() == "ACR-Splits-Setup.exe");
        var digest = asset.GetProperty("digest").GetString() ?? "";
        if (!Regex.IsMatch(digest, @"^sha256:[a-fA-F0-9]{64}$")) throw new IOException("Update has no valid SHA-256 digest");
        var expected = "https://github.com/" + Repo + "/releases/download/" + tag + "/ACR-Splits-Setup.exe";
        if (asset.GetProperty("browser_download_url").GetString() != expected) throw new IOException("Unexpected update source");
        var size = asset.GetProperty("size").GetInt64();
        if (size <= 0 || size > 300 * 1024 * 1024) throw new IOException("Invalid update size");
        return new(next, new Uri(expected), digest[7..], size);
    }

    internal static async Task VerifyDownload(string path, Release release)
    {
        if (new FileInfo(path).Length != release.Size) throw new IOException("Incomplete update");
        await using var input = File.OpenRead(path);
        if (!Convert.ToHexString(await SHA256.HashDataAsync(input)).Equals(release.Digest, StringComparison.OrdinalIgnoreCase))
            throw new IOException("Update checksum mismatch");
    }

    internal static async Task<bool> Check()
    {
        var home = InstallRoot();
        if (home is null) return false; // Development copies keep their own data and binaries.
        try
        {
            using var client = new HttpClient();
            client.DefaultRequestHeaders.UserAgent.ParseAdd("ACR-Splits/" + Current.ToString(3));
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(6));
            using var response = await client.GetAsync("https://api.github.com/repos/" + Repo + "/releases/latest", timeout.Token);
            response.EnsureSuccessStatusCode();
            using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(timeout.Token));
            var release = ParseRelease(document.RootElement, Current);
            if (release is null) return false;
            var folder = Path.Combine(home, "updates"); Directory.CreateDirectory(folder);
            var download = Path.Combine(folder, "setup-" + release.Version.ToString(3) + ".exe");
            using var downloadTimeout = new CancellationTokenSource(TimeSpan.FromMinutes(5));
            using var content = await client.GetAsync(release.Url, HttpCompletionOption.ResponseHeadersRead, downloadTimeout.Token);
            content.EnsureSuccessStatusCode();
            await using (var output = new FileStream(download + ".part", FileMode.Create, FileAccess.Write))
            {
                await using var input = await content.Content.ReadAsStreamAsync(downloadTimeout.Token);
                var buffer = new byte[65536]; long total = 0; int read;
                while ((read = await input.ReadAsync(buffer, downloadTimeout.Token)) > 0)
                {
                    total += read;
                    if (total > release.Size) throw new IOException("Update exceeds expected size");
                    await output.WriteAsync(buffer.AsMemory(0, read), downloadTimeout.Token);
                }
                if (total != release.Size) throw new IOException("Incomplete update");
            }
            await VerifyDownload(download + ".part", release);
            File.Move(download + ".part", download, true);
            var start = new ProcessStartInfo(download) { UseShellExecute = false, CreateNoWindow = true };
            foreach (var arg in new[] { "/SILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/NOCLOSEAPPLICATIONS", "/RESTARTAPP=1", "/DIR=" + home, "--replace", Environment.ProcessId.ToString() }) start.ArgumentList.Add(arg);
            return Process.Start(start) is not null;
        }
        catch (Exception error)
        {
            try { File.WriteAllText(Path.Combine(home, "update.log"), DateTime.UtcNow.ToString("O") + " " + error.Message); } catch (IOException) { }
            return false; // Offline or invalid download: run the already installed app.
        }
    }
}
