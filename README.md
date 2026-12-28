<div align="center">
  <img src="public/images/icon-512x512.png" alt="Warp logo" width="140" height="140">

  # Warp

  Send files, photos and messages between your devices, straight from one to the other.

  **[Open Warp](https://thenetwork1ng.github.io/sharit/)**

  made by networKING
</div>

## What it does

- Sends files, photos and text between phones, tablets and computers in the browser. No account needed.
- Finds devices on the same network by itself.
- Pairs devices with a 6-digit code or QR code, so they find each other on any network.
- Opens temporary public rooms to share with other people.
- Installs as an app on PC and phone, and shows up in the share menu on Android.

## Install it

Open [the app](https://thenetwork1ng.github.io/sharit/), then:

- **PC (Chrome or Edge):** click the install button in the top bar.
- **Android:** tap the install button in the top bar, or choose "Add to Home screen" in the browser menu.
- **iPhone and iPad:** open it in Safari, tap Share, then "Add to Home Screen".

## Hosting

Every push to `main` publishes the app to GitHub Pages with [this workflow](.github/workflows/pages.yml).

GitHub Pages can't run the server that devices use to discover each other, so this version uses the public server of
pairdrop.net for that. To use your own server instead, set the repository variable `SIGNALING_SERVER`
(e.g. `warp.your-domain.com`) and run the workflow again.

To run the app together with its own server:

```bash
npm install
npm start
```

Then open http://localhost:3000. The [docs](docs/host-your-own.md) of the original project cover servers in more detail.

## Licence and credits

Warp is free software under the [GNU General Public License v3](LICENSE).

It is a modified version of [PairDrop](https://github.com/schlagmichdoch/PairDrop) 1.11.5 by schlagmichdoch, which is based
on [Snapdrop](https://github.com/SnapDrop/snapdrop) by Robin Linus. The licences of the included libraries are in
[public/licenses](public/licenses).
