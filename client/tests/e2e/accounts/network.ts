// Sign-up allows 10 per IP an hour (lib/server/accounts/limits.ts), and locally
// every request comes from the same IP ("unknown": clientIp() reads X-Real-IP,
// which only a proxy sets). One run of this folder signs up more than 10
// accounts, and a second run within the hour would hit the limit anyway, so
// each test gets its own made-up client address. The limit itself is covered
// by the integration tests.

const octet = () => Math.floor(Math.random() * 254) + 1;

export const ownNetwork = () => ({ "X-Real-IP": `10.${octet()}.${octet()}.${octet()}` });
