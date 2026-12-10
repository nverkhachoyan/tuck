# Object removal

Research into filling the hole Cut's Remove leaves, done in November 2026. Remove hides the selection with the image's mask, so what's behind an object shows as transparency. A model could paint in what was probably there instead. Not built.

## Recommendation

Leave it for now. Build it with MI-GAN once two things are settled:

1. **Whether its weights may ship in a commercial app.** The published sources can't settle it (see [Training data terms](#training-data-terms)): Places2's terms limit the images to non-commercial research and say nothing about models trained on them, while MI-GAN's weights are published under MIT. Settling it takes a lawyer's opinion or a written answer from the Places team. LaMa has the same question.
2. **How it runs on a phone.** Every number below is from a Mac. The iOS simulator can't run Core ML models (MobileSAM's encoder fails there as well), and the Android emulator on the Mac was too slow to measure anything.

MI-GAN rather than LaMa: it's 29.5 MB to LaMa's 208 MB (37 MB quantized), it's plain convolutions that ONNX Runtime already runs on all three platforms, and it filled a 6-megapixel photo in about half a second on WebGPU. LaMa's FFT layers failed on ONNX Runtime Web's WebGPU in two versions, and its quantized file (opset 21) needs a session option set and was tested by its publisher only on ONNX Runtime 1.30's CPU and web builds, not on Core ML or a phone. LaMa was not downloaded: MI-GAN's pictures answered the question of where a fill works.

A fill is a generated guess, so it would need a line in PRODUCT.md, which says "Not planned: generative fill". The line to draw: Tuck fills a hole from the photo's own pixels with no prompt, only after Remove, as a layer that can be deleted, and never as a way to hide something.

## Training data terms

Read in December 2026. Both models were trained on Places2's images: MI-GAN's `migan_512_places2` on Places365, and LaMa's Big-LaMa on Places365-Challenge.

- **Places2's terms** ([download page](http://places2.csail.mit.edu/download-private.html); the same text was on [the public download page in 2021](http://web.archive.org/web/20211204034704/http://places2.csail.mit.edu/download.html), when LaMa was trained): "by downloading the image data you agree to the following terms: You will use the data only for non-commercial research and educational purposes. You will NOT distribute the above images." MIT makes no warranty of non-infringement, and the downloader indemnifies it against claims "arising from your use of the data". Models trained on the data aren't mentioned. Today's [public download page](http://places2.csail.mit.edu/download.html) offers the legacy data only through a form, "for research purposes", while a version 2 is prepared.
- **Places365's own models** ([CSAILVision/places365](https://github.com/CSAILVision/places365)): "The pretrained places-CNN models can be used under the Creative Common License (Attribution CC BY)" and "The copyright of all the images belongs to the image owners." The dataset's authors release models trained on it under a license that allows commercial use. That's the strongest sign they don't treat trained weights as bound by the image terms, though it speaks only for their own models.
- **MI-GAN** ([Picsart-AI-Research/MI-GAN](https://github.com/Picsart-AI-Research/MI-GAN)): code under `LICENSE` and weights under `LICENSE-WEIGHTS`, both MIT, "Copyright (c) 2024 Picsart AI Research (PAIR)". Nothing about the training data's terms. The [Hugging Face file](https://huggingface.co/andraniksargsyan/migan) the app would use is tagged MIT, with an empty model card.
- **LaMa** ([advimman/lama](https://github.com/advimman/lama)): code under Apache 2.0 (Samsung Research). The README's "best model (Places2, Places Challenge)" links to a Hugging Face copy with no license statement of its own, and Apache's section 7 leaves "determining the appropriateness of using or redistributing the Work" to the user.

What's open: the non-commercial terms bind whoever downloaded the images (Picsart, Samsung), not a later user of the weights, and the weights' publishers grant MIT and Apache 2.0. Whether those publishers could grant that for weights from data they agreed to use only non-commercially, and whether trained weights carry the image owners' copyright at all, isn't answered by any source here. That's a legal question. The terms name a contact for questions (Bolei Zhou), so a written answer from the Places team would settle the dataset side.

## What was measured

`migan.onnx` from `huggingface.co/andraniksargsyan/migan` (MIT, 29.5 MB) in headless Chrome on an M1 Mac, with ONNX Runtime Web as the app ships it. The file is the whole pipeline, not the 512-pixel generator alone: it takes the photo and a mask as `uint8` at any size (mask 255 where the photo stays, 0 where it's filled), crops around the hole, fills at 512, and blends the result back. Pixels outside the hole came back unchanged. The holes were Segment Anything's masks from a box around each object, grown 8–12 pixels.

| | WebGPU | WebAssembly, one thread |
|---|---|---|
| Loading the model | 0.8–1.2 s | 0.2 s |
| One fill, 1–6 MP photo | 0.34–0.62 s | 1.2–1.3 s |

The site isn't cross-origin isolated, so WebAssembly gets one thread. Peak memory wasn't measured: the browser's JavaScript heap (about 200 MB with Segment Anything loaded too) leaves out GPU and WebAssembly memory.

## Where a fill works

| Removed | Hole | Result |
|---|---|---|
| A malamute from sky, trees, and snow (6.3 MP) | 12% | Plausible clouds, treeline, and snow, slightly soft |
| Dry grass against the sky (6.3 MP) | 4% | Clean sky |
| A person in a crowd (5.7 MP) | 4% | A blurry ghost of a figure |
| An apple among leaves (0.8 MP) | 15% | Gray mush with smeared leaves |
| A cat against bare branches (4.3 MP) | 37% | A pale ghost of the cat |

A fill works where what's behind the object is sky, water, grass, snow, or another texture without structure, and fails where it's busy: people, branches, leaves. Size matters less than what's behind: the malamute's 12% filled well, the person's 4% didn't. A large hole in a large photo is filled at 512 pixels and stretched, which shows as softness against the photo's grain.

## How it would fit

- **A patch layer, not a change to the image.** An ordinary image layer over the photo holding the filled crop, masked to the hole grown and feathered: no format change, and it can be hidden or deleted like any layer. It doesn't follow the photo's later adjustments or a crop's turn; a fill inside the image layer would, but needs a new format version and new drawing in `ImageLayerView`. The layer is the utility's answer, as with Adjust the selection.
- **What the model sees:** the photo's own pixels, never the layers over it.
- **Where the file is kept:** through the host's `addImage`, as masks are.
- **Never a redaction.** A fill paints a guess over what was there, and a guess can be wrong in a way that shows the original. Redact stays the way to hide something.
- **Offered after Remove**, as a Fill action in its notice, so the hole is the user's choice first.

## Cost

- **App size:** 29.5 MB more, on top of the 44 MB Segment Anything already adds. A 16 MB fp16 LiteRT build exists for Android.
- **Fetched on first use rather than bundled:** by the service worker on web; on-demand resources on iOS and Play Asset Delivery on Android, which follow-ups already raises for Segment Anything.

## What building would take

1. Settle the Places2 question with a lawyer or the Places team, and add the PRODUCT.md line.
2. Measure on an iPhone and an Android phone: load, one fill, peak memory.
3. Run MI-GAN in the module on each platform (the web worker beside Segment Anything's; Core ML on iOS, the CPU on Android), behind a function that takes the photo and a mask.
4. A Fill action in Remove's notice that adds the patch layer as one undo step.
5. Fetch the model on first use, with a notice while it downloads.
