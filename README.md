# HiFi Companion

A plugin for [Obsidian](https://obsidian.md) that turns the new tab page into a tuner front. It is made for the [HiFi](https://github.com/CDevlyn/obsidian-hifi) theme and works with other themes too, in their own lettering.

![The new tab page in dark mode: a large dial with the time and note names, two small dials, a meter, faders, lamps and switches](pictures/wings-dark.png)

- **Main dial:** the time, with recent notes and bookmarks around it. Turn it by dragging, scrolling or with the arrow keys, and press a name to open the note.
- **Small dials:** the age of your daily note, a folder by last edit, open tasks, a countdown, or daily notes this month.
- **Meter:** the words, edited notes or finished tasks of today, with a goal.
- **Faders:** the words, edited notes or new notes of the last seven days.
- **Lamps:** open tasks, unlinked notes, broken links, a folder or a tag. Press one to see the notes behind its number.
- **Window and switches:** a note worth another look, and four commands of your choice.

There are two arrangements, Wings and Pair, and five surfaces. Every part except the main dial can be turned off, and the page fits itself to the size of the tab.

| Pair, on glass | Wings, in a half pane |
| --- | --- |
| ![The Pair arrangement on the glass surface](pictures/pair.png) | ![The Wings arrangement in a narrow pane](pictures/half-pane.png) |

## Install

You need Obsidian 1.11 or later.

1. Download `hifi-companion-1.1.2.zip` from the [latest release](https://github.com/CDevlyn/obsidian-hifi-companion/releases/latest).
2. In Obsidian, open **Settings > Community plugins** and turn community plugins on.
3. Press the folder button beside **Installed plugins**. Your vault's `plugins` folder opens.
4. Unzip the file there, so that you have a `hifi-companion` folder with `main.js`, `manifest.json` and `styles.css` in it.
5. Press the reload button beside **Installed plugins**, turn on **HiFi Companion**, and open a new tab.

## Settings

Choose what each part shows in **Settings > HiFi Companion**, or with the small button in the corner of the new tab page.

To light the dials at 7 PM and turn them off at 7 AM, turn on **Follow system clock** there. With the HiFi theme, also set its **Dial lamp** to **Follow system clock** in Style Settings.

## What it counts

- Words, edited notes and finished tasks count from the day you install the plugin. Only what you type counts as words, not what a sync brings in. Each computer keeps its own count, and the page adds them up.
- The daily note's age starts over when you make the note anew, when most of its text is gone, or when you right-click the dial and say so.
- Notes under Obsidian's **Excluded files** are left out of the tasks, the lamps and the note window.

The plugin doesn't use the internet. Its settings and counts stay in your vault, in the plugin's `data.json`.

## Good to know

- The switches, their shortcuts, **Excluded files** and the button that opens the settings use parts of Obsidian that its plugin documentation doesn't cover. If an update changes them, that part stops working and the rest goes on.
- It has been used on the desktop. It hasn't been tested on phones and tablets.

## Build

Run `npm install`, then `npm run build` to write `main.js`, and `npm test` for the checks.

## License

Copyright (C) 2026 CDevlyn

HiFi Companion is free software under the [GNU General Public License](LICENSE), version 3 or, at your option, any later version. It comes with no warranty.

This is an independent project. It isn't made, sponsored or endorsed by Sony or Obsidian. The pictures show the HiFi theme and made-up notes.
