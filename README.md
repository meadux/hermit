<div align="center">

<img src="docs/logo-dark.png" alt="Hermit" width="380">

**A private desktop front end for local LLMs.**<br>
Talk to the models running on your own PC. Nothing leaves it.

![Version 1.1.0](https://img.shields.io/badge/version-1.1.0-FFC83D?style=flat-square)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-8FA3FF?style=flat-square)
![Electron 45](https://img.shields.io/badge/Electron-45-5EE0A0?style=flat-square)
![Localhost only](https://img.shields.io/badge/network-localhost%20only-FF8A2B?style=flat-square)
[![MIT License](https://img.shields.io/badge/license-MIT-F2EFE8?style=flat-square)](LICENSE)

<br>

<img src="docs/screenshot-graphite.png" alt="hermit showing a coding chat in the Graphite theme" width="900">

</div>

<br>

hermit is a chat window for the models you already run with **llama.cpp, Ollama, LM Studio or KoboldCpp**. It can only reach `127.0.0.1` and `localhost`, keeps every chat encrypted on disk, and has no accounts, telemetry or update checks. Like its namesake, it keeps to its shell.

## Contents

- [Releases](https://github.com/meadux/hermit/releases/latest)
- [Instructions for beginners](#instructions-for-beginners)
- [Highlights](#highlights)
- [Screenshots](#screenshots)
- [Getting started](#getting-started)
- [Supported servers](#supported-servers)
- [Using hermit](#using-hermit)
- [Make it yours](#make-it-yours)
- [Privacy and security](#privacy-and-security)
- [Build from source](#build-from-source)
- [Project layout](#project-layout)
- [Credits](#credits)
- [License](#license)

## Instructions for beginners

New to running AI on your own computer? This walks you through it from zero. You don't need to know how to code.

### 1. What you're setting up

An AI chat like the ones online is two things:

- **A model.** One big file, usually 2 to 40 GB, that holds what the AI learned.
- **An app that runs it.** It loads the model into memory and lets you talk to it.

Online, both live on someone else's computer. Here, both live on yours. With the app this guide recommends, nothing you type leaves your PC.

The trade-off: your PC is smaller than a data center, so you'll run smaller models. They're still very useful for writing, explaining, summarizing, brainstorming and code.

### 2. Check your PC

What matters most is **memory**. The model has to fit in it.

#### Find out what you have

**Windows:** press <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Esc</kbd> to open Task Manager, then go to **Performance**.

- **Memory** shows your RAM, for example 16 GB.
- **GPU** shows your graphics card. Look for **Dedicated GPU memory** (VRAM), for example 8 GB.

**Mac:** open the Apple menu and choose **About This Mac**. It shows your memory, for example 16 GB. Macs with Apple Silicon (M1 and newer) share one pool of memory between the processor and the graphics, so there's no separate VRAM number. That shared memory works well for AI.

**Linux:** open a terminal and run:

```bash
free -h
```

The **Mem** line shows your RAM. If you have an NVIDIA card, run `nvidia-smi` to see its VRAM.

#### Which number to use

- If you have a graphics card with 6 GB or more of VRAM, use the **VRAM**. It's much faster.
- On an Apple Silicon Mac, use your **memory minus about 6 GB**.
- Otherwise, use your **RAM minus about 4 GB** (your system needs the rest).

#### What fits

| Memory for the model | Try models up to |
|---|---|
| 4 GB | 3B |
| 8 GB | 8B |
| 12 GB | 14B |
| 16 GB | 20B |
| 24 GB | 32B |
| 48 GB | 70B |

"8B" means 8 billion parameters. Bigger is smarter but slower and needs more memory. You'll see this number in every model's name.

> **Rule of thumb:** a model's file takes about **0.6 GB per billion parameters** at the usual quality setting (Q4). Leave 1 to 2 GB extra for the conversation itself.

**Graphics cards:** NVIDIA cards are the easiest. AMD and Intel cards work too, best in LM Studio and llama.cpp. No graphics card is fine; it's just slower.

### 3. Pick an app

Use [llama.cpp](https://github.com/ggml-org/llama.cpp). It's free, open source, and it doesn't go online unless you tell it to. Many other apps are built on top of it.

Here's how the popular apps compare on privacy, based on each one's own privacy policy and docs (checked December 2026):

| App | Code | When it goes online |
|---|---|---|
| **llama.cpp** | Open source | Only when you ask it to download a model. Add `--offline` and it won't connect at all. No accounts, no cloud. |
| Ollama | Open source | Downloads its own updates automatically. Its privacy policy says it may collect device and usage info, such as app version and request counts. It offers cloud models that run on Ollama's servers, and those receive your prompts. |
| LM Studio | Closed source | Checks for updates, which sends your app version, operating system and IP address. Model searches are sent too, anonymized. Paid cloud features send your prompts. Its code isn't public, so you can't check what it sends. |

Ollama and LM Studio both say your chats with **local** models stay on your PC, and that they don't keep the prompts sent to their cloud models. llama.cpp goes further. It has no background connections and no cloud models you could send a chat to by mistake. Its code is public, so anyone can check this.

Privacy policies can change. The links are in [Where to learn more](#10-where-to-learn-more) if you want to read them yourself.

**If you'd rather have an app with buttons:** LM Studio is the easiest to use, and [KoboldCpp](https://github.com/LostRuins/koboldcpp) is an open-source single-file option. If you use Ollama, you can switch off its cloud features by setting `OLLAMA_NO_CLOUD=1` (see its [FAQ](https://docs.ollama.com/faq)).

### 4. Install it and get a model

Do the steps for the app you picked.

#### llama.cpp (recommended)

First install it. Follow the part for your computer, then go to [Run it](#run-it).

##### Windows

1. Open PowerShell (press <kbd>Win</kbd>, type **PowerShell**, press Enter) and install it:

   ```powershell
   winget install ggml.llamacpp
   ```

2. Close PowerShell and open it again, so it finds the new commands.

##### Mac

1. Install [Homebrew](https://brew.sh) if you don't have it. Its website shows a one-line command to copy.
2. Open Terminal (press <kbd>Cmd</kbd> + <kbd>Space</kbd>, type **Terminal**, press Enter) and install llama.cpp:

   ```bash
   brew install llama.cpp
   ```

##### Linux

Pick one:

- **Homebrew.** It works on Linux too. Install it from [brew.sh](https://brew.sh), then run:

  ```bash
  brew install llama.cpp
  ```

- **Ready-made files.** Download the Linux build from the [releases page](https://github.com/ggml-org/llama.cpp/releases) and unzip it.
- **Build it yourself.** Follow the [build guide](https://github.com/ggml-org/llama.cpp/blob/master/docs/build.md).

##### Run it

These steps are the same on every computer. On Windows, type the commands in PowerShell. On Mac and Linux, use Terminal.

1. Pick a model on [Hugging Face](https://huggingface.co/models?library=gguf) (see step 5) and copy its name from the top of the page. It looks like `someone/model-name-GGUF`.
2. Start it. The first time, this downloads the model:

   ```bash
   llama-server -hf someone/model-name-GGUF:Q4_K_M --port 8080
   ```

3. Open `http://127.0.0.1:8080` in your browser and chat.

The model runs as long as that window stays open. Close it to stop.

**From now on, start it offline.** Once the model is downloaded, add `--offline` and llama.cpp won't connect to the internet at all:

```bash
llama-server -hf someone/model-name-GGUF:Q4_K_M --port 8080 --offline
```

More options: [llama-server guide](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md).

#### Other apps

The steps below are for the alternatives from step 3. They're written for Windows.

##### LM Studio

Works on Windows, Mac and Linux.

1. Download it from [lmstudio.ai](https://lmstudio.ai) and install it.
2. Open it and go to the **Discover** (search) tab.
3. Search for a model, pick a size that fits your memory (step 2), and press **Download**.
4. When it finishes, go to the **Chat** tab, choose the model at the top, and start typing.

To use LM Studio with another chat app, open the **Developer** tab and turn the server on. Its address is `http://127.0.0.1:1234/v1`.

##### Ollama

Works on Windows, Mac and Linux.

1. Download it from [ollama.com/download](https://ollama.com/download) and install it. On Windows you can instead open PowerShell and run:

   ```powershell
   winget install Ollama.Ollama
   ```

2. Find a model in the [Ollama library](https://ollama.com/library). Each page shows the command to get it.
3. Open PowerShell and run it, using the model's name:

   ```powershell
   ollama run <model-name>
   ```

   The first time, it downloads the model. Then you can chat right there. Type `/bye` to leave.

Handy commands:

| Command | What it does |
|---|---|
| `ollama list` | Shows the models you've downloaded |
| `ollama ps` | Shows what's loaded right now |
| `ollama rm <model-name>` | Deletes a model to free up space |

Ollama keeps running in the background (look for its icon by the clock). Its address for other apps is `http://127.0.0.1:11434/v1`.

##### KoboldCpp

Works on Windows, Mac and Linux. Its releases page has a file for each.

1. Download `koboldcpp.exe` from its [releases page](https://github.com/LostRuins/koboldcpp/releases).
2. Download a model file ending in `.gguf` from [Hugging Face](https://huggingface.co/models?library=gguf) (see step 5).
3. Open `koboldcpp.exe`, choose the model file, and press **Launch**.
4. A chat page opens in your browser. Its address is `http://127.0.0.1:5001`.

### 5. Choose a good model

New models come out every month, so instead of a list, here's how to choose:

1. **Size first.** Pick the biggest one that fits your memory (step 2).
2. **Get the chat version.** Names with **Instruct**, **Chat** or **it** are made for conversation. "Base" models aren't.
3. **Q4_K_M is the safe choice.** It's the usual balance of quality and size. Higher numbers (Q5, Q6, Q8) are a bit better and bigger. Below Q4 gets noticeably worse.
4. **For pictures**, pick a **vision** model. It can read images you attach.
5. **"Thinking" or "reasoning" models** work through a problem before answering. Better for math and logic, slower for chat.

**Where to find models:**

- [Hugging Face](https://huggingface.co/models?library=gguf): the big public library, and where llama.cpp gets models. Look for **GGUF** files.
- [Ollama library](https://ollama.com/library), if you use Ollama
- LM Studio's built-in search, if you use LM Studio

**To compare them:** [LM Arena](https://lmarena.ai) ranks models by people's votes, and [r/LocalLLaMA](https://www.reddit.com/r/LocalLLaMA/) talks about new ones daily.

### 6. Try an uncensored model

We recommend an **abliterated** model, also called **uncensored**.

It's a normal model with its built-in refusals removed. Most models are trained to turn down some questions. A technique called abliteration takes that behavior out, and the rest of the model stays the same. On Hugging Face, these usually have "abliterated" or "uncensored" in the name.

More and more AI tools are filtered. They decide what you're allowed to ask. A model on your own PC that answers you directly is worth having.

**What you get:**

- It doesn't lecture you or refuse normal questions about medicine, law, security, history, fiction and so on.
- You get answers instead of disclaimers.
- It's useful for writers and researchers who deal with dark or touchy topics.
- Nobody else's rules decide what you can ask.
- Because it runs on your PC, nobody sees what you ask either.

**What to watch for:**

- It can be a little less accurate than the original model.
- It will also answer things it shouldn't. You're responsible for how you use it.
- Quality depends on who made it. Some uploads are better than others.
- Stick to uploads that lots of people have downloaded.

**How to find one:** search [Hugging Face](https://huggingface.co/models?library=gguf) for `abliterated GGUF`. Pick a size that fits your memory (step 2), then run it the same way as in step 4.

### 7. Chat

You can chat inside the app you installed. If you'd like a nicer chat window that saves your conversations, connect a separate chat app to its address:

| App | Address to enter |
|---|---|
| LM Studio | `http://127.0.0.1:1234/v1` |
| Ollama | `http://127.0.0.1:11434/v1` |
| KoboldCpp | `http://127.0.0.1:5001/v1` |
| llama.cpp | `http://127.0.0.1:8080/v1` |

**hermit is one of these chat apps.** Press **+** next to Models, pick your app from the list, and press **List models**. See [Getting started](#getting-started).

Other free chat apps that work this way include [Jan](https://jan.ai) and [Open WebUI](https://openwebui.com).

**Tips for better answers:**

- Say what you want and how long: "Explain this in 3 short bullet points."
- Give it the text to work on instead of asking it to remember things.
- Small models can be confidently wrong. Double-check facts that matter.
- Start a new chat when you change topics. Long chats slow down and lose focus.

### 8. If something goes wrong

| Problem | Fix |
|---|---|
| Very slow (a few words per second) | The model is too big, or it isn't using your graphics card. Try a smaller model, and update your [NVIDIA](https://www.nvidia.com/en-us/drivers/) or [AMD](https://www.amd.com/en/support/download/drivers.html) driver. |
| "Out of memory" or it crashes when loading | Pick a smaller model or a lower Q number. Close other big programs. |
| A chat app says "connection refused" | The server isn't running. Start the app (LM Studio server, Ollama, KoboldCpp or llama-server) and check the address. |
| A command "is not recognized" or "not found" | Close and reopen PowerShell or Terminal after installing. |
| Answers are nonsense or repeat forever | You may have a "Base" model. Get the Instruct/Chat version. |
| Disk is filling up | Models are big. Delete ones you don't use (`ollama rm`, or the My Models tab in LM Studio). |

### 9. Words you'll see

| Word | Meaning |
|---|---|
| **Model** | The AI file itself |
| **LLM** | Large language model: the kind of AI that writes text |
| **Parameters (B)** | The model's size, in billions. 8B = 8 billion. |
| **GGUF** | The file format most local apps use |
| **Quantization (Q4, Q8…)** | Shrinking a model to fit in less memory. Lower number = smaller file, lower quality. |
| **Abliterated** | A model with its built-in refusals removed. Also called uncensored. |
| **Token** | A piece of a word. Speed is measured in tokens per second (tok/s). |
| **Context** | How much of the conversation the model can see at once |
| **VRAM** | Your graphics card's memory. Fastest place to run a model. |
| **Server** | The part that runs the model and answers chat apps |
| **Port** | The number at the end of an address, like `11434`. Each app uses its own. |
| **Front end** | A chat window that talks to a server |
| **Prompt** | What you type to the model |
| **System prompt** | Instructions the model gets at the start of every chat |

### 10. Where to learn more

**Official guides**

- [LM Studio docs](https://lmstudio.ai/docs)
- [Ollama docs](https://docs.ollama.com), including [Windows](https://docs.ollama.com/windows) and [FAQ](https://docs.ollama.com/faq)
- [KoboldCpp wiki](https://github.com/LostRuins/koboldcpp/wiki)
- [llama.cpp](https://github.com/ggml-org/llama.cpp), its [server guide](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md) and its [build guide](https://github.com/ggml-org/llama.cpp/blob/master/docs/build.md)

**Privacy policies** (read them yourself; they can change)

- [LM Studio desktop app privacy policy](https://lmstudio.ai/app-privacy)
- [Ollama privacy policy](https://ollama.com/privacy) and [how to turn off Ollama's cloud features](https://docs.ollama.com/faq)
- [llama.cpp `--offline` option](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)

**Models**

- [Hugging Face GGUF models](https://huggingface.co/models?library=gguf) and [what GGUF is](https://huggingface.co/docs/hub/gguf)
- [Ollama library](https://ollama.com/library)
- [LM Arena leaderboard](https://lmarena.ai)

**Community and learning**

- [r/LocalLLaMA](https://www.reddit.com/r/LocalLLaMA/): the main community for running AI at home
- [Hugging Face LLM course](https://huggingface.co/learn/llm-course): free, if you want to understand how it works

**Install help**

- [winget](https://learn.microsoft.com/en-us/windows/package-manager/winget/): the Windows install command used above
- [Homebrew](https://brew.sh): the Mac and Linux install command used above

## Highlights

| | |
|---|---|
| **Local only** | The window is locked to this PC. Every address that isn't `127.0.0.1` or `localhost` is blocked before a request is made. |
| **Encrypted** | Chats, settings and model details are sealed with AES-256-GCM. The key is protected by Windows for your account, so there's no password to remember. |
| **Knows what's running** | Each model shows whether its server is up and whether the right model is loaded. hermit won't send to a model that isn't the one loaded, so an answer never comes from the wrong model. |
| **Organized your way** | Folders, search, and drag-and-drop ordering for chats, models and folders. Chats can delete themselves an hour, a day or a week after their last message. |
| **Reads well** | Markdown, code blocks with a copy button, collapsible reasoning for thinking models, image attachments, and speed stats on every reply. |
| **Looks how you want** | Three themes, three reply fonts, three message styles, and adjustable spacing, width, corners and text size. |

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshot-light.png" alt="Light theme with message bubbles and the Literata reply font"></td>
    <td width="50%"><img src="docs/screenshot-new-chat.png" alt="The new chat screen in the Black theme"></td>
  </tr>
  <tr>
    <td align="center"><sub>Light theme, bubbles, Literata reply font</sub></td>
    <td align="center"><sub>A new chat in the Black theme</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshot-appearance.png" alt="The Appearance panel"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub>Appearance: every option applies as you pick it</sub></td>
  </tr>
</table>

## Getting started

**1. Start a model server.** Use the one you already have. For example:

```powershell
# llama.cpp
llama-server -m path\to\model.gguf -c 8192 --port 8080

# Ollama (runs in the background once installed)
ollama run <model-name>
```

**2. Open hermit.** A fresh install starts with one model called **Local model**, pointing at `http://127.0.0.1:8080/v1`. With no model name set, it uses whatever that server has loaded. When its dot turns solid, you're ready.

**3. Add your own models.** Press **+** next to Models, pick your server from the list, and press **List models** to choose from what the server offers. Give it a name, and optionally save the command you use to start it.

**4. Chat.** Type and press **Enter**. Drop, paste or attach up to six images for vision models.

> [!TIP]
> hermit never starts or stops your servers. If you save a model's **start command**, the terminal button in the top bar copies it, ready to paste into PowerShell. While the server is off the button shows its full label; once the server answers, it shrinks to an icon.

## Supported servers

Anything with an OpenAI-style API on this PC works. These have presets:

| Server | Address | Notes |
|---|---|---|
| llama.cpp (`llama-server`) | `http://127.0.0.1:8080/v1` | A preset for port `9931` is included too. |
| Ollama | `http://127.0.0.1:11434/v1` | hermit reads which models are loaded, and tells you to `ollama pull` one that's missing. |
| LM Studio | `http://127.0.0.1:1234/v1` | Only models LM Studio has loaded count as running. |
| KoboldCpp | `http://127.0.0.1:5001/v1` | |
| Anything else | Any `127.0.0.1` or `localhost` port | Choose **Custom**, and add an API key if your server asks for one. |

### What the dots mean

The shape shows the state:

| Dot | Meaning |
|---|---|
| ● solid | Running and ready |
| ◐ half | The server is up, but a different model is loaded. hermit offers to switch to it. |
| ○ ring | The server isn't running |

## Using hermit

### Keyboard shortcuts

| Keys | Action |
|---|---|
| <kbd>Enter</kbd> | Send |
| <kbd>Shift</kbd> + <kbd>Enter</kbd> | New line |
| <kbd>Esc</kbd> | Stop the reply, or close the open menu or panel |
| <kbd>Ctrl</kbd> + <kbd>N</kbd> | New chat |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>N</kbd> | New folder |
| <kbd>Ctrl</kbd> + <kbd>B</kbd> | Show or fold the sidebar |
| <kbd>Ctrl</kbd> + <kbd>,</kbd> | Appearance |
| <kbd>F2</kbd> | Rename the focused chat, model or folder |
| <kbd>Alt</kbd> + <kbd>↑</kbd> / <kbd>↓</kbd> | Move the focused chat, model or folder |

### Arranging the sidebar

- Drag models, folders and chats into any order.
- Drag a chat onto a folder to file it, or onto the **Chats** heading to take it out again.
- Once you move a chat, your order sticks and new chats start at the top. The clock button next to **Chats** goes back to most-recent order.
- Drag the sidebar's edge to resize it. Drag past its narrowest width to fold it to icons, and double-click the edge to reset it.

### The window

hermit draws its own window so its corners can be rounder than Windows allows. Its minimize, maximize and close buttons work as usual, the window resizes from any edge or corner, and double-clicking the top bar maximizes it. The one thing missing is the Snap layouts menu that appears when you hover a maximize button.

### Pinning to the taskbar

Run `hermit.exe` from the folder you want to keep it in, then right-click its taskbar icon and choose **Pin to taskbar**. The pin opens that exe, so if you move it later, pin it again.

### Settings

| Setting | What it does |
|---|---|
| System prompt | Instructions sent at the start of every chat |
| Temperature, Top P, Max tokens | Sampling controls passed to your server (`0` max tokens means no limit) |
| Delete chats automatically | Off, or 1 hour, 1 day or 7 days after a chat's last message |
| Export chats / Import chats | Save all chats to a JSON file, or bring them back. API keys are never exported. |
| Delete all chats | Clears every chat |
| Erase everything and close | Deletes all of hermit's data on this PC and closes it |

## Make it yours

Open **Appearance** with the palette button or <kbd>Ctrl</kbd> + <kbd>,</kbd>.

| Option | Choices |
|---|---|
| Theme | Black, Graphite, Light |
| Text size | 13 to 19 px |
| Reply font | Atkinson Hyperlegible, Literata, Mono |
| Messages | Clean, Bubbles, Terminal |
| Spacing | Compact, Cozy, Roomy |
| Width | Narrow, Medium, Wide |
| Corners | Sharp, Soft, Round |
| Folded sidebar | Icons, or nothing |
| Reasoning | Show it as it's written, or hide it and see a short status like "Thinking..." until the answer starts |
| Motion | Full or reduced |

## Privacy and security

<details open>
<summary><b>Network</b></summary>

- The window can only connect to `127.0.0.1` and `localhost`. Every other address is refused twice: at name lookup and before each request.
- Messages to your model go straight to this PC. hermit ignores proxy settings, refuses redirects (so a server can't pass your chat on to another address), and never looks `localhost` up in DNS or the hosts file.
- Fonts and icons are bundled. hermit loads nothing from the internet, and spellcheck is off because it would download dictionaries.
- There are no accounts, analytics, crash reports or update checks.

</details>

<details open>
<summary><b>Data on disk</b></summary>

Everything lives in `%APPDATA%\Local Chat`:

| File | Holds |
|---|---|
| `chats.enc` | Your chats, encrypted with AES-256-GCM |
| `prefs.enc` | Settings, models (with API keys and start commands), folders, appearance and sidebar order, encrypted the same way |
| `chat-key` | The random 256-bit key, protected by Windows for your user account (DPAPI) |

A copy of the folder on another PC, another Windows account or in a backup can't be read. Saves are atomic, so a crash mid-save can't corrupt your chats. If the files can't be opened, hermit says so and never saves over them.

</details>

<details open>
<summary><b>The app itself</b></summary>

- The interface runs sandboxed, with context isolation and no Node.js access. A strict Content Security Policy allows only hermit's own files.
- Only hermit's own page can ask for your files or reach a model server.
- The built exe refuses to start with a debugger attached, can't be run as plain Node.js, ignores `NODE_OPTIONS`, and only loads its own packaged code (Electron fuses with asar integrity checks).
- hermit never runs commands. Start commands are only copied to your clipboard.

</details>

> [!IMPORTANT]
> What this doesn't protect against: another program running under **your** Windows account can ask Windows for the key the same way hermit does. Exported files are plain JSON, so keep them somewhere safe.

## Build from source

You need [Node.js](https://nodejs.org) (LTS) on Windows.

```powershell
npm install
npm start        # run it
npm run dist     # build a portable dist\hermit.exe
```

<details>
<summary><b>If <code>npm start</code> says Electron failed to install</b></summary>

Newer npm versions skip Electron's setup step, and on Node 26 that step can also stop halfway while unzipping. After `npm install`, run this in the project folder to unpack Electron from npm's download cache:

```powershell
node node_modules/electron/install.js
Remove-Item node_modules/electron/dist -Recurse -Force
mkdir node_modules/electron/dist
tar -xf (Get-ChildItem "$env:LOCALAPPDATA\electron\Cache" -Recurse -Filter "electron-v*-win32-x64.zip" | Select-Object -First 1).FullName -C node_modules/electron/dist
Set-Content -Path node_modules/electron/path.txt -Value electron.exe -NoNewline
```

</details>

<details>
<summary><b>Testing on a copy of your data</b></summary>

An unpacked copy started with `--hermit-test` reads `HERMIT_DATA_DIR`, a folder that must be named `Local Chat`. Built copies ignore both, so they always use your real data.

```powershell
$env:HERMIT_DATA_DIR = "C:\some\test\Local Chat"
npx electron . --hermit-test
```

</details>

The exe isn't code-signed yet, so Windows may show an "unknown publisher" warning the first time it runs.

## Project layout

```
hermit/
├── main.js        App window, network lock and encrypted storage
├── preload.js     The small, fixed bridge between the interface and main.js
├── index.html     Interface markup and icons
├── app.js         Interface behavior: chats, models, folders, streaming, settings
├── style.css      Themes and layout
├── mark.js        The logo, drawn as one line (sidebar, title bar, new chat screen)
├── icon.png       Program icon
├── fonts/         Bundled fonts and their licenses
└── docs/          Images for this README
```

## Credits

Fonts are bundled under the [SIL Open Font License](https://openfontlicense.org); each license is in `fonts/`.

- [Pacifico](https://fonts.google.com/specimen/Pacifico) for the wordmark
- [Atkinson Hyperlegible Next and Mono](https://www.brailleinstitute.org/freefont/) for the interface and code
- [Literata](https://fonts.google.com/specimen/Literata) as the serif reply font
- [IBM Plex Mono](https://github.com/IBM/plex) as the fallback monospace font

## License

hermit is open source under the [MIT License](LICENSE). You can use, change and share it, including in your own projects, as long as you keep the license notice. The bundled fonts keep their own [SIL Open Font License](https://openfontlicense.org).

<br>

<div align="center">
<sub>Open source under the MIT License.</sub>
</div>
