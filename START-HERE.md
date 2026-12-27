# Start here: install and run Hearth

You don't need to know anything about Terminal or programming. You need:

- A Mac with Apple silicon (M1, M2, M3 or newer) running macOS 14 or later. Apple menu > About This Mac shows the chip.
- About 20 GB of free space.
- An internet connection for the one-time install. After that, Hearth works offline.

> Hearth is an experiment. It is **not therapy** and not an emergency service, and it never contacts anyone. Please don't use it for sensitive personal conversations yet.

## 1. Download Hearth

1. On Hearth's GitHub page, click the green **Code** button, then **Download ZIP**.
2. Open your Downloads folder and double-click the ZIP. You now have a folder such as `Hearth-main`.
3. Optional: move that folder to somewhere permanent, like your Documents folder. Do this before you install, because Hearth keeps everything inside this folder.

## 2. Open the Hearth window

1. In the folder, double-click **Hearth.command**.
2. The first time, macOS says it can't verify the file, because Hearth comes straight from GitHub rather than the App Store. Click **Done**.
3. Open **System Settings > Privacy & Security**, scroll down, and click **Open Anyway** next to "Hearth.command". Enter your Mac password if asked, then click **Open**.
   - On older macOS you can instead right-click **Hearth.command** and choose **Open**.
4. A Terminal window appears briefly, then the **Hearth** window opens with green buttons. Leave the Terminal window alone.

From now on you only need to double-click **Hearth.command**.

## 3. Use the buttons

| Button | What it does |
| --- | --- |
| **Install** | Sets everything up once. It asks before downloading anything (about 7 to 17 GB), then asks you to choose a **password**. You'll type that password to open what Hearth remembers. Installing can take 15 to 60 minutes, and the window shows progress. Afterwards the button says **Update**. |
| **Run** | Starts Hearth and opens it in the Brave browser. Allow the microphone when Brave asks. While Hearth is running, the button turns red and says **Stop**. Keep the Hearth window open while you use Hearth. Closing it also stops Hearth. |
| **Float on my desktop** | Starts Hearth as a small orb that stays above your other windows, without Brave. The first time, your Mac may need Apple's free Command Line Tools; the window asks first. The microphone starts off. Click the small microphone on the orb to talk, click the orb for its menu, and drag it wherever you like. Allow the microphone when your Mac asks. To stop, choose **Quit Hearth** in the menu, or press **Stop**. |
| **Uninstall** | Shows exactly what will be deleted and asks you to confirm. Then it removes everything Hearth remembers, its models and its parts. To remove the folder too, drag it to the Trash afterwards. |

**Forgot password?** Click the link at the bottom of the window to choose a new one. Everything Hearth remembers is kept.

**Brave:** Hearth uses the free [Brave browser](https://brave.com/download/). If Brave isn't installed, the window offers to open its download page.

## If something goes wrong

- Click **Show details** in the window to see what happened, then press the button again. An interrupted download picks up where it stopped.
- "Hearth needs a Mac with Apple silicon" means this Mac has an Intel chip. Hearth can't run on it.
- When you ask for help, include the files in your home folder under **Library > Logs > Hearth Setup**. They never contain your password.

## For developers

`./Hearth.command install | run | orb | password | status | uninstall` does the same steps in a terminal. Missing Python 3.11+ is installed privately with [uv](https://docs.astral.sh/uv/), which needs no admin rights or Homebrew. The models are those in `config/models.json`, downloaded by `scripts/install_models.sh`. See `docs/LOCAL_LAPTOP.md` for the test-bed details.
