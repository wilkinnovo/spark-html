# spark-html-dev-tls

HTTPS for your spark-html dev server, so you can test browser APIs that need
a secure context (camera, microphone, geolocation, service workers) from a
real phone on your network. Those APIs only work over `https://` or on
`localhost`, so a dev URL like `http://192.168.x.x:3000` can't use them. This
package puts a TLS proxy with a self-signed certificate in front of your dev
server.

It's only for testing and doesn't change your setup. Your `dev` script stays
plain HTTP, and you add a `secure` script next to it.

```json
{
  "scripts": {
    "dev": "bun spark-ssr",
    "secure": "bun spark-html-dev-tls"
  }
}
```

```bash
bun run dev      # unchanged — http://localhost:3000
bun run secure   # https://<your-lan-ip>:3000  → open this on your phone
```

`secure` looks at your project to find the dev server (a `spark.json` or
`pages/` folder means spark-ssr; a `spark.config.js` means spark-html-bun),
starts it on a private port and serves it over HTTPS. It works the same for
SSR, client-only and prerendered apps.

## What it handles

- Normal requests are streamed through.
- spark-ssr's live reload and live data (`/__spark/reload` and
  `/__spark/live`, Server-Sent Events) stay open as streams.
- spark-html-bun's hot reload WebSocket (`/__spark_hmr`) is passed through.
- Secure cookies work. The proxy sets `x-forwarded-proto: https`, so the dev
  server marks session and flash cookies as `Secure`.

## Requirements and options

The certificate is made with `openssl`, which comes with macOS and Linux (on
Windows, use Git Bash or WSL). There are no npm dependencies. The certificate
is saved in `.spark/dev.{pem,key}`, covers `localhost`, `127.0.0.1` and your
local IP addresses, and is reused until it's close to expiring.

```bash
spark-html-dev-tls --port 8443            # pick the HTTPS port
spark-html-dev-tls --cert c.pem --key k   # bring your own cert (e.g. mkcert, for no warning)
spark-html-dev-tls -- bun spark-ssr       # skip auto-detect; wrap an explicit command
```

A self-signed certificate makes the browser warn you once. Accept it, or make
a trusted certificate with [mkcert](https://github.com/FiloSottile/mkcert) and
pass it with `--cert` and `--key`. This is for development only. In production
your host or reverse proxy normally handles HTTPS.
