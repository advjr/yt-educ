# Style Guide: What If Shorts

Based on `reference.mp4` (73 s, "Why do the rich keep getting richer? One chicken explains it").
Use this for every video so the channel looks like one world.

## What makes the reference work

1. **Hook in 3 seconds, framed as a question that splits two sides:** "Why do the rich keep getting richer while the poor get poorer?"
2. **A guide character right after the hook:** "One chicken explains it." This promises a simple answer.
3. **A reset that makes the setup fair:** "One day, all wealth is taken away. Everyone is poor." The same starting point for everyone.
4. **A split into 2 or 3 groups that make different choices.** The viewer picks a side in their head.
5. **Time skips push the story forward:** "Three days later", "Three weeks later", "A few months after that".
6. **The payoff names the lesson in one line:** "The poor, the middle class, and the rich."
7. **Pace:** about 195 words in 73 seconds (about 160 words per minute). A new shot every 2 to 3 seconds. Short sentences. Small jokes ("Best dinner in three days. Last dinner, too.").

## Our version (do not copy the reference's chicken)

- **Narrator character:** Professor Goat. A small white goat in round glasses and a red bow tie. He holds a wooden pointer and explains things at a green chalkboard. He appears right after the hook in every video ("Professor Goat explains it.").
- **People:** bean-shaped cartoon people with thick black outlines, dot eyes and simple mouths. Archetypes repeat across videos: the rich man (top hat, gold vest), the worker (flat cap, brown coat), the baker (white hat), the kid (striped shirt).
- **Sets:** bright 3D-rendered toy-town. Cobblestone streets, pastel European houses, wooden barrels, market stalls, a blue sky with puffy clouds.
- **Look:** 2D characters on 3D sets, saturated colors, soft sunlight, slight tilt-shift depth of field.

### Image prompt style prefix (use in EVERY image prompt)

```
Vertical 9:16 cartoon frame. Flat 2D cartoon characters with thick black outlines, bean-shaped bodies, simple dot eyes, placed in a bright stylized 3D-rendered toy town: cobblestone streets, pastel European houses, wooden barrels, blue sky with puffy white clouds. Saturated colors, soft sunlight, slight tilt-shift depth of field, playful explainer-video style. No text, no letters, no watermark.
```

Put the shot description after the prefix. For Professor Goat shots, attach the approved goat reference image (made once in video 1) so he looks the same every time.

## Shot plan per video

- Length: 60 to 75 seconds, about 160 to 190 words.
- About 20 to 25 still shots (one every 2 to 3 seconds), each with a slow push-in or pan done in ffmpeg (free).
- 3 or 4 animated clips of 5 seconds (made with Higgsfield, these cost credits): the hook, the reset moment, the twist and the payoff.
- Kling 4.0 Flash is the default animation model (7.5 credits per 5-second clip). Hailuo (6 credits for 6 seconds) is the budget fallback. Use Seedance 2.0 (22.5 credits) only for the hook shot, and only if the test shows it is worth it.
- Default image model: GPT Image 2.6 at medium quality (1 credit). Seedream 5.0 Lite (1 credit) is the alternative. Nano Banana 2 (2 credits) is the option for keeping Professor Goat consistent from a reference image.

## Captions

- One or two words at a time, timed from Whisper.
- Bold white sans-serif text with a thick black outline, centered a little below the middle of the frame.
- Key words (numbers, "rich", "poor", the twist word) can be yellow.

## Audio

- Narration: ElevenLabs v4 through Higgsfield. A warm, slightly amused male storyteller voice, clear and quick. Pick one voice and keep it for the whole channel.
- Music: a light, bouncy background track at a low volume (about -22 dB under the voice).
- Small sound effects on the jokes (pop, whoosh, coin clink).

## Rules

- Faith-neutral: no god or religion as the cause. Use "One night, every coin in the world vanished." or "Imagine if..." instead.
- Each script is a new story, not a template with the nouns swapped (YouTube demotes repetitive content).
- Turn on the AI-generated content label on every platform.
