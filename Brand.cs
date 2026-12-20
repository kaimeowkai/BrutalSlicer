using System.Text.Json.Nodes;

partial class Studio {
 string brandColor="";
 Icon? activeBadge;
 void SetBrand(JsonNode r){
  int[] sizes=[16,24,32,48,64,128,256];
  if(r["icons"] is not JsonArray a||a.Count!=sizes.Length)return;
  using var data=new MemoryStream();
  using var writer=new BinaryWriter(data);
  writer.Write((ushort)0);writer.Write((ushort)1);writer.Write((ushort)a.Count);
  var images=new List<byte[]>();int offset=6+16*a.Count;
  for(int i=0;i<a.Count;i++){
   string image=a[i]?.ToString()??"";if(image.Length>400000)return;
   byte[] png=Convert.FromBase64String(image);
   if(png.Length<24||BitConverter.ToUInt32(png)!=0x474E5089||System.Buffers.Binary.BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(16))!=sizes[i]||System.Buffers.Binary.BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(20))!=sizes[i])return;
   images.Add(png);writer.Write((byte)sizes[i]);writer.Write((byte)sizes[i]);writer.Write((ushort)0);
   writer.Write((ushort)1);writer.Write((ushort)32);writer.Write(png.Length);writer.Write(offset);offset+=png.Length;
  }
  foreach(var image in images)writer.Write(image);
  data.Position=0;
  using var icon=new Icon(data,32,32);
  var old=activeBadge;activeBadge=(Icon)icon.Clone();Icon=activeBadge;old?.Dispose();
  brandColor=r.Str("color");
  if(test&&brandColor.Equals("#ffa464",StringComparison.OrdinalIgnoreCase))File.WriteAllBytes(Path.Combine(root,"badge.ico"),data.ToArray());
 }
}
