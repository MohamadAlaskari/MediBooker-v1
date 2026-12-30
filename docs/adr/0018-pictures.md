# 0018. Pictures: sent through the API, encoded anew, kept behind the storage port

Status: Accepted — 2026-12-30 (M01 part 3)

## Context

A practice can show pictures of its rooms on its page and its logo on every page, and a doctor can have a photo (BR-22 to BR-24). They are the first files of the product, and they differ from the attachments of R02 (BR-17). They are made to be public. And a photo of a doctor is shown only while that doctor agrees to it: when the doctor takes the consent back, it has to be gone at once (GDPR Art. 7(3)).

A file from outside can carry more than a picture: the place and the time it was taken, the camera, a thumbnail of the uncut original, a second file behind the picture, or a size that fills the memory once it is decoded.

The files lie behind the port of [ADR 0015](0015-object-storage.md). Such a storage takes part in no transaction of the database, and the port cannot list what it holds. Which provider production uses is still open, so nothing here may depend on one.

## Decision

1. **Uploads go through the API,** as the bytes of one picture in the body of the request, not by a signed address of the storage. The API asks for the sign-in, the role and the rate limit before it reads a byte, it stops at 10 MB, and it hangs up on a body cut into more than 100,000 pieces. Nothing unchecked ever lies in the storage. Four routes take such a body. They are named by method and address in `common/http/picture-upload.ts`, because every other route takes JSON only ([05 §1](../architecture/05-errors-i18n-tokens.md)), and a test compares that list with the contract. An instance takes four uploads at a time, two of them from one account; one more is 429.
2. **Every picture is encoded anew** (`PictureEncoder`, with [sharp](https://sharp.pixelplumbing.com) and its library libvips).
   - The first bytes decide whether it is a JPEG, a PNG or a WebP, never the name or the header.
   - Only the parts that a still picture needs reach a decoder (`domain/picture-container.ts`): the pixels, and what says how to draw them, such as the colours and how the camera was held. Comments, further frames and everything behind the end stay outside. A file with more parts than a real one has is refused.
   - What the file says about its size is checked before a pixel is decoded: at most 50 megapixels, 16,384 pixels on the longer side, and 150 MB in memory. The memory is counted for every file as if it were decoded as a whole, because that depends on more than its header says.
   - Only the three decoders needed are switched on. One picture is decoded at a time, on one thread, for at most 20 seconds.
   - The upload is decoded once, to plain pixels, and every file is made from those, as WebP. No metadata, thumbnail or second file gets any further.
   - A file with an error is refused. One with a mere warning is not, because phones write such files.
3. **A few fixed files per picture,** so that a browser takes the one that fits: a picture of the practice in 480 and 960 pixels and in its own width up to 1,920; a photo of a doctor as a square of 96, 256 and 512; the logo as one file within 512 × 256, without the margins of the upload. Nothing is enlarged. A logo that cannot be seen on a light ground is refused (`NOT_VISIBLE`).
4. **First the row, then the files, then the yes.** A row in `pictures` is the only list of the files.
   - It is written before the files, and it is no picture until `stored_at` is set. That happens in the transaction that also writes the audit row and takes an older picture away.
   - A removed picture is marked (`removed_at`) and answers 404 from the commit on. Its files are deleted right after the commit, and its row after them.
   - What an error or a stopped process leaves behind, the hourly job `picture-sweep` deletes: an upload that never finished after one hour, the files of removed pictures, and a photo that nobody agreed to after 30 days.
5. **A photo of a doctor waits for the doctor** (BR-24). Practice management or the doctor uploads it, and neither of them agrees by choosing a file.
   - The consent is one of its own (`PHOTO`), names exactly this picture and the version of the text, and only the doctor's own account gives it. Another photo needs a new yes.
   - Taking it back deletes the photo. So does an account that stops being the doctor. A photo that was public is journaled (`PHOTO_WITHDRAWN`, [ADR 0005 §8](0005-multi-tenancy.md#8-backups-and-restore)).
   - Practice management can remove a photo but never agree to one. It cannot upload one for a doctor without an account, because nobody could agree to it.
6. **Files are read through the API, and every view asks the database** whether this caller may see this picture now.
   - A visitor's browser keeps the file and asks again before every use, with its `ETag` (`Cache-Control: private, no-cache`); the files for the team are `no-store`, like every answer behind the sign-in. No shared cache keeps one, and the web does not use `next/image`, because the copies it makes would outlive a consent.
   - There are three addresses: the pictures of a published page; the logo of the installation, also while its page is not public, for the sign-in pages; and all of them for the team, where a waiting photo is only for its doctor and practice management.
   - A photo of a person carries `X-Robots-Tag: noindex`. It is never the preview picture of a shared link and never part of the structured data.
7. **Without a storage the product runs without pictures.** The answers say so (`uploads: false`), the web then offers no upload, and a route that needs the storage answers 503.

## Consequences

- **Any provider will do.** A browser never talks to the storage for a picture. So the storage needs no public address, no signed requests and no CORS rules, and a new provider is an adapter ([ADR 0015](0015-object-storage.md#adding-a-provider)).
- **The API carries the traffic of the pictures:** a few small queries per view, and the file when the browser does not have it. That suits one installation per practice ([ADR 0016](0016-one-installation-per-practice.md)). A CDN in front would have to ask as well, or a withdrawn photo would stay.
- **The memory for uploads is bounded:** at most 40 MB of bodies under way, each in one buffer, and one picture being decoded. The largest valid pictures took up to 200 MB, so the API's container has 768 MB instead of 512 MB.
- **The API knows how the three formats are put together.** sharp limits the pixels and the time, but not what a decoder reads beside the pixels. The security review showed what that means: the packed comments of a PNG of 800 KB took 2.7 GB, and no time limit stops a WebP of 200,000 frames or a JPEG of 6,000 scans. So the API walks through the parts of a file itself, about 200 lines without a decoder in them. A new part of a format that changes how a picture looks has to be added there.
- **No virus scan.** Of an upload only its pixels are kept, so there is no file left to scan. The attachments of R02 are kept as they are and still need one (D15).
- **After a restore, database and storage can differ.** A row whose files were deleted since then answers 404. Files stored after the backup have no row any more, and the port cannot list them. The restore command (OPS) has to deal with both, and it replays `PHOTO_WITHDRAWN`.
- **HEIC and AVIF are refused.** The file dialog asks for the three types only. How an iPhone answers that is not measured yet.
- **sharp is a native library.** Its binaries are optional packages for each platform, without an install script. It has the version Next brings, so there is one copy. libvips comes as a shared library of its own under the LGPL, version 3 or later, and the images we deliver contain it.

## Alternatives considered

- **A signed upload straight into the storage,** as R02 plans it for attachments: it spares the API the traffic, but an unchecked file would lie in the storage, a signed address cannot bind size or type, and the storage would need an address that a browser reaches.
- **Keeping the original** and making the files from it on request: the original holds the place and the camera, and it would need a virus scan.
- **`next/image` or an image service:** a cache of its own, which a withdrawn consent does not reach.
- **A public container or a CDN:** then the storage decides who sees a picture, and for how long.
- **The files in the database:** everything in one transaction, but every backup and every view of a picture would carry them.
