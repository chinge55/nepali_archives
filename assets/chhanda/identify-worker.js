// The draft stays on this device. Only static, versioned code is fetched.
const version = new URL(import.meta.url).searchParams.get('v');
const load = () => Promise.all(['engine', 'identify'].map(name =>
  import('./' + name + '.js?v=' + encodeURIComponent(version))));
let identify;
self.onmessage = async ({data}) => {
  try {
    if (!identify) {
      const [scanner, {createIdentifier}] = await load();
      identify = createIdentifier(scanner, data.metres);
    }
    self.postMessage(identify(data.text, data.options));
  } catch {
    self.postMessage({failed: true});
  }
};
