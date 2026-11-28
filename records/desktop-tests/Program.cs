using System.Text.Json;
using System.Security.Cryptography;
var checks = 0;
void Assert(bool value, string message) { if (!value) throw new Exception(message); checks++; }
object Document(string tag="v0.8.8", string? digest=null, string? url=null, long size=2, bool draft=false, bool prerelease=false) => new {
    tag_name=tag,draft,prerelease,assets=new[]{new {name="ACR-Splits-Setup.exe",digest=digest??"sha256:"+new string('a',64),browser_download_url=url??"https://github.com/Faviogames/ACR-Splits/releases/download/"+tag+"/ACR-Splits-Setup.exe",size}}
};
StartupUpdate.Release? Parse(object data) {using var doc=JsonDocument.Parse(JsonSerializer.Serialize(data));return StartupUpdate.ParseRelease(doc.RootElement,new Version(0,8,7));}
Assert(Parse(Document())?.Version==new Version(0,8,8),"Valid fixed-repository release rejected");
Assert(Parse(Document(tag:"v0.8.7")) is null,"Current version selected");
Assert(Parse(Document(tag:"v0.8.6")) is null,"Downgrade selected");
Assert(Parse(Document(draft:true)) is null,"Draft selected");
Assert(Parse(Document(prerelease:true)) is null,"Prerelease selected");
foreach(var invalid in new[]{Document(digest:"sha256:"+new string('z',64)),Document(digest:"missing"),Document(url:"https://evil.test/setup.exe"),Document(url:"https://github.com/Other/ACR-Splits/releases/download/v0.8.8/ACR-Splits-Setup.exe"),Document(url:"https://github.com/Faviogames/ACR-Splits/releases/download/v0.8.8/ACR-Splits-Setup.exe?redirect=evil"),Document(size:0),Document(size:301L*1024*1024)}) {
    try {Parse(invalid);throw new Exception("Invalid release admitted");}catch(IOException){checks++;}
}
var root=Path.Combine(Path.GetTempPath(),"acr-updater-test-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(root);
try {
    var app=Path.Combine(root,"versions","0.8.7");Directory.CreateDirectory(app);
    File.WriteAllText(Path.Combine(root,"current.txt"),"0.8.7");
    Assert(StartupUpdate.InstallRoot(app)==root,"Installed data root lost");
    Assert(StartupUpdate.InstallRoot(Path.Combine(root,"desktop-bin")) is null,"Development profile treated as installed");
    var previous=Environment.GetEnvironmentVariable("ACR_RECORDS_DATA");
    try {Environment.SetEnvironmentVariable("ACR_RECORDS_DATA",Path.Combine(root,"data"));Assert(StartupUpdate.DataDirectory==Path.Combine(root,"data"),"Legacy data environment ignored");}
    finally {Environment.SetEnvironmentVariable("ACR_RECORDS_DATA",previous);}
    var file=Path.Combine(root,"download.part");File.WriteAllBytes(file,new byte[]{1,2});
    var digest=Convert.ToHexString(SHA256.HashData(new byte[]{1,2}));
    var release=new StartupUpdate.Release(new Version(0,8,8),new Uri("https://github.com"),digest,2);
    await StartupUpdate.VerifyDownload(file,release);checks++;
    File.WriteAllBytes(file,new byte[]{2,1});
    try {await StartupUpdate.VerifyDownload(file,release);throw new Exception("Tampered file admitted");}catch(IOException){checks++;}
    File.WriteAllBytes(file,new byte[]{1});
    try {await StartupUpdate.VerifyDownload(file,release);throw new Exception("Truncated file admitted");}catch(IOException){checks++;}
}finally{Directory.Delete(root,true);}
Assert(!await StartupUpdate.Check(),"Development copy attempted update");
Console.WriteLine(JsonSerializer.Serialize(new{result="PASS",checks}));
