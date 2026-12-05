# huluFund Mobile (placeholder)

This directory is reserved for the future mobile app (React Native / Expo recommended).

## Planned stack

- **Expo + React Native** sharing the same huluFund REST API (`http://localhost:4000` in dev)
- Reuse auth JWT, fundraisers, donations, and KYC endpoints from `backend/`
- i18n: English, Amharic (`am`), Afaan Oromoo (`om`) — same locale keys as `web/src/i18n`

## Suggested next steps

```bash
cd mobile
npx create-expo-app@latest . --template blank-typescript
```

Point `EXPO_PUBLIC_API_URL` at the API service from Docker Compose.
