/**
 * The body of a response as UTF-8 text, read chunk by chunk and cancelled as soon as it passes
 * `max` bytes, so an oversized answer is never buffered whole. `tooLarge` builds the error the
 * caller wants thrown at that point.
 */
export async function readBoundedText(
  response: Response,
  max: number,
  tooLarge: () => Error
): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
}
