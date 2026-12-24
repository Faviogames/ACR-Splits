// Resource loader adapted from QuickDriveLauncher.cs (MIT, see bundled LICENSE).
using System;
using System.Collections;
using System.IO;
using System.Management.Automation;
using System.Management.Automation.Language;
using System.Management.Automation.Runspaces;

public static class QuickDriveScripts
{
    public static ScriptBlock Load(string name)
    {
        var assembly = typeof(QuickDriveScripts).Assembly;
        using (var reader = new StreamReader(assembly.GetManifestResourceStream(name)))
        {
            Token[] tokens;
            ParseError[] errors;
            var path = Path.Combine(Path.GetDirectoryName(assembly.Location), "app", name);
            var ast = Parser.ParseInput(reader.ReadToEnd(), path, out tokens, out errors);
            if (errors.Length > 0) throw new ParseException(errors);
            return ast.GetScriptBlock();
        }
    }

    public static int Main(string[] args)
    {
        try
        {
            if (args.Length == 0 || args.Length % 2 != 0) return 1;
            var options = new Hashtable(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < args.Length; i += 2)
            {
                if (!args[i].StartsWith("-")) return 1;
                options.Add(args[i].Substring(1), args[i+1]);
            }
            Console.OutputEncoding = new System.Text.UTF8Encoding(false);
            Environment.SetEnvironmentVariable("PSModulePath",
                Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\Modules"));
            using (var space = RunspaceFactory.CreateRunspace())
            using (var shell = PowerShell.Create())
            {
                space.Open();
                space.SessionStateProxy.SetVariable("Entry", Load("Rally.ps1"));
                space.SessionStateProxy.SetVariable("Options", options);
                shell.Runspace = space;
                // Bind options as data, including the complete calendar.
                shell.AddScript("& $Entry @Options | ConvertTo-Json -Depth 7 -Compress");
                var output = shell.Invoke();
                if (shell.HadErrors) throw new InvalidOperationException(shell.Streams.Error[0].ToString());
                if (output.Count != 1) return 1;
                Console.WriteLine(output[0]);
                return 0;
            }
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error.Message);
            return 1;
        }
    }
}
