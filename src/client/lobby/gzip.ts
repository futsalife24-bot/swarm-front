export async function decompressLobbyGzip(body: ReadableStream<Uint8Array<ArrayBuffer>>) {
  if (typeof DecompressionStream === "function") {
    const stream = body.pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).arrayBuffer();
  }

  const { gunzipSync } = await import("three/addons/libs/fflate.module.js");
  const packed = await new Response(body).arrayBuffer();
  return gunzipSync(new Uint8Array(packed)).buffer;
}
