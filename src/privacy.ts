// Best-effort "network meter". It wraps the ways page JavaScript can send data
// (fetch, XMLHttpRequest, sendBeacon) and counts what goes out after load.
// It is a visible sanity check, not a cryptographic proof: the strongest proof
// is that every tool still works with the network switched off.

export interface Meter {
  calls: number;
  bytes: number;
}

function sizeOf(body: unknown): number {
  if (body == null) return 0;
  if (typeof body === 'string') return new TextEncoder().encode(body).length;
  if (body instanceof Blob) return body.size;
  if (body instanceof ArrayBuffer) return body.byteLength;
  if (ArrayBuffer.isView(body)) return body.byteLength;
  if (body instanceof URLSearchParams) return new TextEncoder().encode(body.toString()).length;
  return 0;
}

export function initPrivacyMeter(onChange: (m: Meter) => void): void {
  const meter: Meter = { calls: 0, bytes: 0 };
  const hit = (body: unknown) => {
    meter.calls += 1;
    meter.bytes += sizeOf(body);
    onChange({ ...meter });
  };

  const origFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    hit(init?.body);
    return origFetch(input, init);
  };

  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    hit(body);
    return origSend.call(this, body);
  };

  const origBeacon = navigator.sendBeacon?.bind(navigator);
  if (origBeacon) {
    navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
      hit(data);
      return origBeacon(url, data);
    };
  }

  onChange({ ...meter });
}
