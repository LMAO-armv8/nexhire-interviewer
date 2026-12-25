// Gives the web app its own address. Cloud Run cannot do that in Mumbai, so this passes every request on to it.
export default {
  fetch(request, env) {
    // Only the server changes. A path like //other.example/x must not become another server.
    const target = new URL(request.url)
    const { protocol, host } = new URL(env.TARGET)
    target.protocol = protocol
    target.host = host
    const forwarded = new Request(target, request)
    // Cloud Run sees Cloudflare as the visitor. The key proves to the API that the address given here is the real one.
    forwarded.headers.set('x-visitor-address', request.headers.get('cf-connecting-ip') ?? '')
    forwarded.headers.set('x-forwarder-key', env.FORWARDER_KEY)
    // The browser follows redirects, not this program.
    return fetch(forwarded, { redirect: 'manual' })
  },
}
