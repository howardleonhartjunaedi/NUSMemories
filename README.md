# NUS Winter Camp Memories 2026

**Build a Christmas tree out of light with your bare hands, then walk inside it to find our winter camp.**

### ▶ [Open the website](https://nus-memories.vercel.app)

Best on a laptop with a webcam, in Chrome or Edge. No camera? The mouse and keyboard work for everything.

![The finished tree, made of particles, with lights, baubles, gifts and a star](docs/tree.jpg)

| Opening | Gallery | Ending |
|---|---|---|
| ![The title made of snow](docs/opening.jpg) | ![Photos in a curved row](docs/gallery.jpg) | ![The thank-you with six names](docs/ending.jpg) |

## How it goes

Press **Start**, allow the camera and follow the hints in the corner.

| Step | With your hands | With the mouse |
|---|---|---|
| Scatter the title | Raise your hand | Click |
| Bring the snow | Close your hand, then open it | Click |
| Grow the tree | Hold one palm open and circle a finger of the other hand | Move in circles |
| Light the star | Pinch | Press and hold |
| String the lights | Point and move your finger | Move down |
| Bring the gifts | Close both hands, then burst them open | Click |
| Call the reindeer | Make a heart with both hands | Click |
| Let it snow | Open your hand and wave | Shake from side to side |
| Go inside the tree | Spread your fingers | Scroll in |

### In the gallery

The pictures move on by themselves: a photo stays for two seconds, and a video plays to its end first. You can always take over.

- **Swipe** with one finger for the next picture.
- **Close your hand** to grab the row, move it, and open your hand to throw it. It has weight, so a harder throw goes further.
- **Pinch** quickly to choose a picture at the side, or to stop and start a video.
- **End the tour** appears after five seconds and leads to the thank-you.

### Keys

| Key | What it does |
|---|---|
| Space | Next moment. Hold it to grow the tree or string the lights |
| ← → | Turn the tree, or go to another picture |
| M | Sound off and on |
| E | Go to the ending |
| R | Start again |
| Esc | Back |

## Privacy

Your camera picture stays in your browser. It is used there to find your hand, and is never uploaded or saved.

## Run it on your own computer

There is nothing to install or build, it only needs a small web server. With [Python](https://www.python.org):

```bash
git clone https://github.com/howardleonhartjunaedi/NUSMemories.git
cd NUSMemories
python -m http.server 8000
```

Then open <http://localhost:8000>. Opening `index.html` by double-clicking does not work, because browsers block the modules and the camera there.

Useful extras in the address:

| Address | What it does |
|---|---|
| `/?tune` | Sliders for how the gallery looks and moves |
| `/?stats` | Frames per second and number of particles |
| `/?full` | Every particle, also on built-in graphics |

## Use your own pictures

All words and pictures are listed in [`content/content.json`](content/content.json), and the files are in `content/media/`. One picture looks like this:

```json
{ "id": "01", "type": "photo", "src": "content/media/my-photo.jpg", "title": "", "date": "", "description": "", "alt": "What the photo shows" }
```

For a video, use `"type": "video"` and add a `"poster"` with a still picture. `names`, `madeBy`, `thanks` and `music` are in the same file.

## How it is made

Plain HTML, CSS and JavaScript, without a framework or a build step.

- **1.26 million particles** make the title, tree, gifts, reindeer and ending. They are moved and drawn on the graphics card with WebGL 2 shaders.
- **Hand tracking** runs in a background worker, so the picture stays smooth. Its 21 points per hand are turned into gestures in `js/gestures.js`.
- **Built-in graphics** get a lighter version by themselves: a quarter of the particles, and cheaper ways to nearly the same picture.

```
index.html        the page
css/              its look
js/main.js        puts everything together and runs the show
js/scene/         tree, title, gifts, reindeer, snow and light
js/museum.js      the gallery        js/look.js   its settings
js/ending.js      the thank-you
js/gestures.js    hand points to gestures
js/hand-input.js  gestures to actions        js/input.js  mouse and keyboard
content/          words, photos and videos
vendor/  fonts/   other people's work, with their licences
```

## Credits

Made by **Howie and Anny**, with Group 3 of the NUS Winter Camp 2026: Howard Leonhart Junaedi, Yu-An Huang, Sharron Symphony Caesarico, Esha Nair, Qiu Xiangting and Qiu Zebin.

Built with [Three.js](https://threejs.org) (MIT), [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) (Apache 2.0) and the typeface [Instrument Serif](https://github.com/Instrument/instrument-serif) (SIL Open Font License).

The photos and videos show real people. Please do not copy or reuse them.
