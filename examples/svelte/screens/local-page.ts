export function buildLocalPage(page: number) {
  const label = `Page ${page}`;
  return {
    html: `<!DOCTYPE html>
<html>
  <head>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { box-sizing: border-box; margin: 0 }
      html, body { width: 100%; height: 100%; background: #09131f; color: #fff; font: 600 18px -apple-system, system-ui, sans-serif }
      body { display: flex; align-items: center; justify-content: center }
      .chip { background: #13243a; border: 1px solid #4fd1a5; border-radius: 12px; padding: 12px 20px; color: #4fd1a5; letter-spacing: .02em }
    </style>
  </head>
  <body>
    <div class="chip">${label}</div>
    <script>window.ReactNativeWebView.postMessage(${JSON.stringify(label)})</script>
  </body>
</html>`,
  };
}
