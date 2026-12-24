using System.Diagnostics;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class Program
{
    internal static string WindowTitle = "ACR Splits";

    [STAThread]
    private static void Main(string[] args)
    {
        if (StartupUpdate.RedirectToCurrent()) return;
        // Only the separate rehearsal build has this local configuration file.
        var config = Path.Combine(AppContext.BaseDirectory, "practice-launcher.txt");
        if (StartupUpdate.InstallRoot() is null && File.Exists(config))
        {
            var role = args switch
            {
                [] => "organizer",
                ["--driver"] => "driver",
                ["--discord"] => "discord",
                _ => null
            };
            if (role == null) return;
            WindowTitle = "ACR Splits · Rally practice";
            Environment.SetEnvironmentVariable("ACR_QUICK_DRIVE", File.ReadAllText(config).Trim());
            Environment.SetEnvironmentVariable("ACR_SPLITS_PRACTICE", role);
            Environment.SetEnvironmentVariable("ACR_RECORDS_DATA", Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "ACRSplits", "RallyPractice"));
        }
        using var mutex = new Mutex(true, @"Local\ACR_MOD_RECORDS_DESKTOP", out var first);
        if (!first)
        {
            var window = FindWindow(null, WindowTitle);
            if (window == IntPtr.Zero)
                MessageBox.Show("Close the other ACR Splits window first.", WindowTitle);
            if (window != IntPtr.Zero) { ShowWindow(window, 9); SetForegroundWindow(window); }
            return;
        }
        if (StartupUpdate.Check().GetAwaiter().GetResult()) return;
        ApplicationConfiguration.Initialize();
        Application.Run(new RecordsWindow());
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr FindWindow(string? className, string windowName);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
}

internal sealed class RecordsWindow : Form
{
    private readonly WebView2 browser = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(21, 21, 22) };
    private readonly HttpClient client = new() { Timeout = TimeSpan.FromSeconds(2) };
    private readonly string records = Directory.Exists(Path.Combine(AppContext.BaseDirectory, "records")) ? Path.Combine(AppContext.BaseDirectory, "records") : Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, ".."));
    private readonly string data = StartupUpdate.DataDirectory;
    private Process? worker;
    private string origin = "", token = "";
    private bool closing, allowClose;
    private string language = "en";
    private string T(string en, string es) => language == "es" ? es : en;
    private Size regularSize = new(1300, 940);

    public RecordsWindow()
    {
        try
        {
            using var settings = JsonDocument.Parse(File.ReadAllText(Path.Combine(data, "settings.json")));
            if (settings.RootElement.TryGetProperty("language", out var saved) && saved.ValueKind == JsonValueKind.String && saved.GetString() == "es") language = "es";
        }
        catch (Exception error) when (error is IOException or JsonException) { }
        Text = Program.WindowTitle;
        BackColor = Color.FromArgb(21, 21, 22);
        ClientSize = regularSize;
        MinimumSize = new Size(940, 720);
        StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(browser);
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Shown += async (_, _) => await Initialize();
        FormClosing += OnClosing;
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        int dark = 1;
        DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int));
    }

    private async Task<bool> ReadRuntime()
    {
        var file = Path.Combine(data, "runtime.json");
        if (!File.Exists(file)) return false;
        try
        {
            using var runtime = JsonDocument.Parse(await File.ReadAllTextAsync(file));
            var value = runtime.RootElement;
            var address = value.GetProperty("origin").GetString()!;
            var secret = value.GetProperty("token").GetString()!;
            if (!Uri.TryCreate(address, UriKind.Absolute, out var uri) || uri.Scheme != "http" || uri.Host != "127.0.0.1") return false;
            using var request = new HttpRequestMessage(HttpMethod.Get, address + "/api/state");
            request.Headers.Add("X-App-Token", secret);
            using var response = await client.SendAsync(request);
            if (!response.IsSuccessStatusCode) return false;
            using var state = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            if (state.RootElement.GetProperty("app").GetString() != "ACR MOD RECORDS") return false;
            origin = address; token = secret;
            return true;
        }
        catch (Exception error) when (error is IOException or HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException) { return false; }
    }

    private async Task Initialize()
    {
        try
        {
            if (!await ReadRuntime())
            {
                var root = Path.GetFullPath(Path.Combine(records, ".."));
                var embedded = Path.Combine(root, "python", "python.exe");
                var start = new ProcessStartInfo(File.Exists(embedded) ? embedded : Path.Combine(root, "_internal", "wrcg2acr-worker.exe"))
                {
                    WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true
                };
                start.ArgumentList.Add("-m"); start.ArgumentList.Add("records.app");
                start.Environment["PYTHONPATH"] = root;
                start.Environment["ACR_RECORDS_DATA"] = data;
                if (StartupUpdate.InstallRoot() is not null ||
                    (File.Exists(Path.Combine(root, "rally", "RallyHost.exe")) &&
                     !File.Exists(Path.Combine(root, "practice-launcher.txt"))))
                    start.Environment["ACR_SPLITS_PRACTICE"] = "installed";
                worker = Process.Start(start) ?? throw new IOException(T("Could not start the local engine.", "No se pudo iniciar el motor local."));
                for (int attempt = 0; attempt < 40 && !await ReadRuntime(); attempt++)
                {
                    if (worker.HasExited) throw new IOException(T("The local engine stopped. Check app.log in the app data folder.", "El motor local terminó. Revisa app.log en la carpeta de datos de la app."));
                    await Task.Delay(250);
                }
                if (origin.Length == 0) throw new IOException(T("The local engine did not respond in time.", "El motor local no respondió a tiempo."));
            }
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(data, "webview"));
            await browser.EnsureCoreWebView2Async(environment);
            browser.CoreWebView2.Settings.AreDevToolsEnabled = false;
            browser.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
            browser.CoreWebView2.Settings.IsStatusBarEnabled = false;
            browser.CoreWebView2.NavigationStarting += (_, args) => { if (!args.Uri.StartsWith(origin + "/", StringComparison.Ordinal)) args.Cancel = true; };
            browser.CoreWebView2.NewWindowRequested += (_, args) => args.Handled = true;
            browser.CoreWebView2.PermissionRequested += (_, args) => args.State = CoreWebView2PermissionState.Deny;
            browser.CoreWebView2.WebMessageReceived += OnMessage;
            browser.Source = new Uri(origin + "/#" + token);
        }
        catch (Exception error)
        {
            MessageBox.Show(this, T("Could not open ACR Splits.\n\n", "No se pudo abrir ACR Splits.\n\n") + error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    private bool settingUp;
    private async Task SetupRally()
    {
        if (settingUp) return;
        settingUp = true;
        var status = "failed";
        try
        {
            var plan = await RallyCommand("Plan");
            var path = plan.GetProperty("path").GetString();
            var id = plan.GetProperty("id").GetString()!;
            string review;
            if (plan.GetProperty("kind").GetString() == "install")
            {
                var files = plan.GetProperty("files").EnumerateArray().Select(file => file.GetString());
                review = T("Install the included rally add-on? The unsigned UE4SS runtime loads with ACR. No original game files will be replaced.",
                           "¿Instalar el complemento de rally incluido? UE4SS no tiene firma digital y se carga al abrir ACR. Se conservan los archivos originales del juego.")
                    + "\n\n" + path + "\n" + string.Join("\n", files);
            }
            else
            {
                review = T("Update the rally session script?", "¿Actualizar el script de rally?") + "\n\n" + path
                    + "\n\n" + T("Backup", "Copia de seguridad") + "\n" + plan.GetProperty("backup").GetString();
            }
            if (IsDisposed) return;
            if (MessageBox.Show(this, review + "\n\nPlan " + id, Text, MessageBoxButtons.YesNo,
                    MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            {
                status = "cancelled";
                return;
            }
            if ((await RallyCommand("Apply", id)).GetProperty("ready").GetBoolean()) status = "ready";
        }
        catch (Exception error) when (error is IOException or InvalidOperationException or JsonException
            or System.ComponentModel.Win32Exception or OperationCanceledException or UnauthorizedAccessException)
        { status = "failed"; }
        finally
        {
            settingUp = false;
            if (!IsDisposed) browser.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { action = "rallySetup", status }));
        }
    }

    // No executable, paths or approval tokens are accepted from the WebView.
    private static async Task<JsonElement> RallyCommand(string action, string? approval = null)
    {
        var folder = Path.Combine(AppContext.BaseDirectory, "rally");
        var info = new ProcessStartInfo(Path.Combine(folder, "RallyHost.exe"))
        {
            WorkingDirectory = folder, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, StandardOutputEncoding = Encoding.UTF8,
            ArgumentList = { "-Action", action }
        };
        if (approval != null) { info.ArgumentList.Add("-Approval"); info.ArgumentList.Add(approval); }
        using var process = Process.Start(info) ?? throw new InvalidOperationException();
        var output = process.StandardOutput.ReadToEndAsync();
        await process.WaitForExitAsync();
        if (process.ExitCode != 0) throw new InvalidOperationException();
        return JsonSerializer.Deserialize<JsonElement>(await output);
    }

    private async void OnMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        if (!args.Source.StartsWith(origin + "/", StringComparison.Ordinal)) return;
        try
        {
            using var document = JsonDocument.Parse(args.WebMessageAsJson);
            var message = document.RootElement;
            switch (message.GetProperty("action").GetString())
            {
                case "language":
                    language = message.GetProperty("language").GetString() == "es" ? "es" : "en";
                    break;
                case "close": Close(); break;
                case "login":
                    var loginUrl = message.GetProperty("url").GetString()!;
                    if (Uri.TryCreate(loginUrl, UriKind.Absolute, out var login) && login.Scheme == "https" && login.Host == "yhqsxrqzkzroesbxvzka.supabase.co" && login.AbsolutePath == "/auth/v1/authorize" && login.IsDefaultPort && login.UserInfo.Length == 0)
                        Process.Start(new ProcessStartInfo(loginUrl) { UseShellExecute = true });
                    break;
                case "weekends":
                    Process.Start(new ProcessStartInfo("https://acrsplits.online/#/weekends") { UseShellExecute = true });
                    break;
                case "setupRally":
                    await SetupRally();
                    break;
                case "championships":
                    Process.Start(new ProcessStartInfo("https://acrsplits.online/#/championships") { UseShellExecute = true });
                    break;
                case "website":
                    var stage = message.TryGetProperty("stage", out var stageValue) ? stageValue.GetString() : null;
                    var website = "https://acrsplits.online";
                    if (stage is not null && System.Text.RegularExpressions.Regex.IsMatch(stage, @"^(?:Wrcg[A-Za-z0-9_]{1,90}|ContourLidar83d59aac2cc7FullForward)$")) website += "/#/stage/" + stage;
                    Process.Start(new ProcessStartInfo(website) { UseShellExecute = true });
                    break;
                case "compact":
                    bool compact = message.GetProperty("enabled").GetBoolean();
                    if (compact) { regularSize = ClientSize; MinimumSize = new Size(380, 470); ClientSize = new Size(430, 535); }
                    else { MinimumSize = new Size(940, 720); ClientSize = regularSize; }
                    TopMost = compact;
                    break;
                case "export":
                    using (var dialog = new SaveFileDialog { Title = T("Export result", "Exportar resultado"), Filter = T("JSON result (*.json)|*.json", "Resultado JSON (*.json)|*.json"), FileName = "ACR-MOD-RECORDS-result.json", AddExtension = true, OverwritePrompt = true })
                    {
                        if (dialog.ShowDialog(this) != DialogResult.OK) return;
                        var result = message.GetProperty("result");
                        await File.WriteAllTextAsync(dialog.FileName, JsonSerializer.Serialize(result, new JsonSerializerOptions { WriteIndented = true }), Encoding.UTF8);
                        browser.CoreWebView2.PostWebMessageAsJson("{\"action\":\"exported\"}");
                    }
                    break;
            }
        }
        catch (Exception error) when (error is JsonException or IOException or UnauthorizedAccessException or KeyNotFoundException or InvalidOperationException or System.ComponentModel.Win32Exception)
        { MessageBox.Show(this, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning); }
    }

    private async void OnClosing(object? sender, FormClosingEventArgs e)
    {
        if (allowClose) return;
        e.Cancel = true;
        if (closing) return;
        closing = true;
        try
        {
            if (origin.Length > 0)
            {
                using var request = new HttpRequestMessage(HttpMethod.Post, origin + "/api/shutdown");
                request.Headers.Add("X-App-Token", token); request.Headers.Add("Origin", origin);
                request.Content = new StringContent("{}", Encoding.UTF8, "application/json");
                using var response = await client.SendAsync(request);
                response.EnsureSuccessStatusCode();
            }
            if (worker is { HasExited: false })
            {
                using var wait = new CancellationTokenSource(TimeSpan.FromSeconds(8));
                await worker.WaitForExitAsync(wait.Token);
            }
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or OperationCanceledException)
        { MessageBox.Show(this, T("Engine shutdown was not confirmed. The saved trace is preserved.\n", "No se confirmó el cierre del motor. La traza ya escrita se conserva.\n") + error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning); }
        finally { allowClose = true; browser.Dispose(); client.Dispose(); worker?.Dispose(); Close(); }
    }

    [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
    [DllImport("user32.dll")] private static extern bool DestroyIcon(IntPtr icon);
}
