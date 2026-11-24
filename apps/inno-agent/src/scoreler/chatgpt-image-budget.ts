import sharp from 'sharp';

// The desktop bridge accepts 24 MiB including instructions, tool schemas and
// the turn ID. Leave headroom for that envelope and tool follow-ups.
const TARGET_BYTES = 22 * 1024 * 1024;
const MAX_DATA_URL_CHARS = 16 * 1024 * 1024;
const DATA_URL_HEADER = /^data:image\/(?:jpeg|png|webp|gif);base64,/;

type ImagePart = { type: 'input_image'; image_url: string };
function imageParts(value:unknown):unknown[]|undefined {
  const item=value as {role?:string;type?:string;content?:unknown;output?:unknown}|null;
  if(item?.role==='user'&&Array.isArray(item.content))return item.content;
  if(item?.type==='function_call_output'&&Array.isArray(item.output))return item.output;
}
function isImagePart(value: unknown): value is ImagePart {
  const item = value as Partial<ImagePart> | null;
  return item?.type === 'input_image' && typeof item.image_url === 'string';
}

async function smallerImage(url: string): Promise<string | undefined> {
  const header = url.match(DATA_URL_HEADER);
  if (!header || url.length > MAX_DATA_URL_CHARS) return;
  try {
    const jpeg = await sharp(Buffer.from(url.slice(header[0].length), 'base64'), { limitInputPixels: 48_000_000 })
      .rotate()
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 82 })
      .toBuffer();
    const result = 'data:image/jpeg;base64,' + jpeg.toString('base64');
    if (result.length < url.length) return result;
  } catch {
    // Unsupported or damaged input is left unchanged for the normal error path.
  }
}

/** Fit a newly assembled provider request. Saved images and their order stay intact. */
export async function fitChatGPTImages(request: { input: unknown[] }, signal?: AbortSignal): Promise<void> {
  const entries=request.input.flatMap(item=>{const content=imageParts(item);return content?.some(isImagePart)?[{item,content}]:[];});
  if (!entries.length) return;
  let bytes = Buffer.byteLength(JSON.stringify(request));
  if (bytes <= TARGET_BYTES) return;

  // The converted request owns these objects. Compress older photos first,
  // keeping this turn's images at their original quality when there is room.
  for (const user of entries) {
    for (const image of user.content.filter(isImagePart)) {
      signal?.throwIfAborted();
      if (bytes <= TARGET_BYTES) return;
      const smaller = await smallerImage(image.image_url);
      if (smaller) {
        bytes -= image.image_url.length - smaller.length;
        image.image_url = smaller;
      }
    }
  }

  let newestUser: unknown;
  for (let i = request.input.length - 1; i >= 0; i--) {
    const item = request.input[i] as { role?: string } | null;
    if (item?.role === 'user') { newestUser = item; break; }
  }
  const omitted = {type:'input_text', text:'[Some older photos in this message were omitted from this request to fit the size limit. They are still saved in the chat. Do not assume their contents.]'};
  for (const user of entries) {
    if (bytes <= TARGET_BYTES) break;
    if(user.item===newestUser||user===entries.at(-1))continue;
    let removed = false;
    for (const image of user.content.filter(isImagePart)) {
      if (bytes <= TARGET_BYTES) break;
      user.content.splice(user.content.indexOf(image), 1);
      bytes -= Buffer.byteLength(JSON.stringify(image)) + 1;
      if (!removed) {
        user.content.push(omitted);
        bytes += Buffer.byteLength(JSON.stringify(omitted)) + 1;
        removed = true;
      }
    }
  }
}
