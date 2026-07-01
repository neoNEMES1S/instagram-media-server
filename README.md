# Insta Media Saver

Cross-platform Expo app for saving Instagram posts or reels that the user owns or has permission to download.

The mobile app intentionally does not scrape Instagram pages or bypass platform access controls. It accepts an Instagram share URL, sends it to a resolver backend that you control, and downloads only the returned direct media URLs. Direct `.mp4`, `.jpg`, `.jpeg`, `.png`, and `.webp` URLs can also be saved for local testing.

## Run

PowerShell blocks `npm.ps1` on this machine, so use `npm.cmd`:

```powershell
cd D:\Codex\instagram-media-saver
npm.cmd install
npm.cmd start
```

Then press `a` for Android, `i` for iOS on macOS, or scan the Expo QR code.

## Resolver Contract

Set `EXPO_PUBLIC_RESOLVER_URL` in `.env`:

```env
EXPO_PUBLIC_RESOLVER_URL=http://localhost:8000/resolve
```

The app sends:

```json
{
  "url": "https://www.instagram.com/reel/...",
  "consent": true
}
```

The backend should validate the user, confirm that the media can be saved, and return:

```json
{
  "sourceUrl": "https://www.instagram.com/reel/...",
  "ownerUsername": "account",
  "caption": "Optional caption",
  "media": [
    {
      "url": "https://cdn.example.com/video.mp4",
      "type": "video",
      "filename": "reel.mp4",
      "thumbnailUrl": "https://cdn.example.com/thumb.jpg"
    }
  ]
}
```

`type` can be `image` or `video`.

## Notes

- Use official/authorized APIs or user-provided exports in the resolver.
- Public Instagram share URLs do not guarantee downloadable media access.
- iOS builds require macOS/Xcode or EAS Build.

"# instagram-media-server" 
