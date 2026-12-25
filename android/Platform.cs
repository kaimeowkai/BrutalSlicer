using Android.Security.Keystore;
using Java.Security;
using Javax.Crypto;
using System.Text.Json.Nodes;
using Android.Graphics;
using Path=System.IO.Path;
enum DataProtectionScope{CurrentUser}
// Each installation has its own non-exportable AES key.
static class ProtectedData {
 const string alias="brutal.printer.v1";
 static IKey Key(){
  using var store=KeyStore.GetInstance("AndroidKeyStore")!;
  store.Load(null);
  if(store.GetKey(alias,null) is IKey old)return old;
  using var gen=KeyGenerator.GetInstance("AES","AndroidKeyStore")!;
  using var spec=new KeyGenParameterSpec.Builder(alias,KeyStorePurpose.Encrypt|KeyStorePurpose.Decrypt)
    .SetBlockModes("GCM")!.SetEncryptionPaddings("NoPadding")!.SetKeySize(256)!.Build();
  gen.Init(spec);return gen.GenerateKey()!;
 }
 public static byte[] Protect(byte[] input,byte[]? unused,DataProtectionScope scope){
  using var c=Cipher.GetInstance("AES/GCM/NoPadding")!;c.Init(CipherMode.EncryptMode,Key());
  var iv=c.GetIV()!;if(iv.Length!=12)throw new Exception("Unexpected keystore IV.");
  return [..iv,..c.DoFinal(input)!];
 }
 public static byte[] Unprotect(byte[] input,byte[]? unused,DataProtectionScope scope){
  using var c=Cipher.GetInstance("AES/GCM/NoPadding")!;
  c.Init(CipherMode.DecryptMode,Key(),new Javax.Crypto.Spec.GCMParameterSpec(128,input[..12]));
  return c.DoFinal(input[12..])!;
 }
}
partial class Studio {
 static object LetterPaths(JsonNode r){
  string text=r.Str("content").Trim().Replace("\r","");
  if(text.Length is <1 or >120||text.Count(c=>c=='\n')>3)throw new Exception("Use 1–120 characters on up to four lines.");
  var names=new[]{"Sans","Serif","Monospace","Condensed","Heavy"};
  var extra=Android.App.Application.Context.Assets!.List("ui/fonts")!.Where(f=>f.StartsWith("remote_")&&f.EndsWith(".ttf")).Select(f=>f[7..^4]);
  var faces=names.Concat(extra).ToArray();
  var face=faces.Contains(r.Str("font"))?r.Str("font"):names[0];
  var style=(r.Yes("bold")?TypefaceStyle.Bold:0)|(r.Yes("italic")?TypefaceStyle.Italic:0);
  var font=names.Contains(face)?Typeface.Create(face switch{"Heavy"=>"sans-serif-black","Condensed"=>"sans-serif-condensed",_=>face.ToLowerInvariant()},style):Typeface.CreateFromAsset(Android.App.Application.Context.Assets!,"ui/fonts/remote_"+face+".ttf");
  using var paint=new Paint{TextSize=160,TextAlign=r.Str("align") switch{"left"=>Paint.Align.Left,"right"=>Paint.Align.Right,_=>Paint.Align.Center}};
  paint.SetTypeface(font);using var path=new Android.Graphics.Path();int line=0;
  foreach(var t in text.Split('\n')){using var sub=new Android.Graphics.Path();paint.GetTextPath(t,0,t.Length,0,190*line++,sub);path.AddPath(sub);}
  var points=path.Approximate(.18f)!;
  List<List<float[]>> contours=[];List<float[]> ring=[];
  for(int i=0;i<points.Length;i+=3){
   if(i==0||points[i]==points[i-3]){ring=[];contours.Add(ring);}
   ring.Add([points[i+1],-points[i+2]]);
  }
  contours.RemoveAll(x=>x.Count<3);
  if(contours.Count==0)throw new Exception("This font cannot draw these characters.");
  return new{faces,face,contours,regular=style==0};
 }
}
