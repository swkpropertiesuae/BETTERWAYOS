# Betterway Inside (iOS + Android)

Native shell for the live Inside web app (`/inside`): team chat, client WhatsApp, Cloud PBX calling, assigned leads
with remarks, and the day log. It loads the same server as the OS, so features and live updates stay current.

```bash
cd inside-mobile && npm install && npx expo start
```

Build store binaries with EAS (`eas build -p android|ios`). Bundle id: `com.betterwaymortgages.inside`.
Set `EXPO_PUBLIC_API_URL` to point at a staging server.
