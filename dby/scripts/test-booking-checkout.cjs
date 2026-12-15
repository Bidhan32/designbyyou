const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const esbuild = require('esbuild');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://dby.test/', pretendToBeVisual: true });
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame;
for (const name of ['window', 'document', 'HTMLElement', 'Event', 'MouseEvent']) globalThis[name] = dom.window[name];
globalThis.sessionStorage = window.sessionStorage;
window.scrollTo = () => {};
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { MemoryRouter } = require('react-router-dom');
const id = '00000000-0000-4000-8000-000000000001';
let cancellations = 0, finishCancel;
let root, finishPayment, confirms = 0, verifies = 0, failVerify = true, status = 'requires_payment_method';
const user = { id: 'creator', full_name: 'Creator', email: 'creator@example.test' };
globalThis.__checkout = {
  user,
  api: {
    get: async url => ({ data: url.endsWith('/payment') ? {
      booking: { id, designer_id: 'designer', agreed_price: 100, brief_text: 'Test brief', status: 'pending' },
      designerName: 'Designer', clientSecret: 'pi_test_secret', paymentIntentStatus: status,
      payment: { baseAmount: 100, connectionFee: 5, totalCharged: 105, currency: 'usd' },
    } : { data: url.endsWith('/designers') ? [{ id: 'designer', full_name: 'Linen Studio' }] : [] } }),
    post: async url => {
      if (url === `/p2p-bookings/${id}/cancel-checkout`) {
        cancellations++;
        return new Promise(resolve => { finishCancel = resolve; });
      }
      if (url === `/p2p-bookings/${id}/check-payment`) return { data: { status: "success" } };
      assert.equal(url, '/p2p-bookings/verify-escrow');
      verifies++;
      if (failVerify) throw new Error('Confirmation temporarily unavailable');
      return { data: { status: 'success' } };
    },
  },
  stripe: {
    retrievePaymentIntent: async () => ({ paymentIntent: { status } }),
    confirmCardPayment: () => { confirms++; return new Promise(resolve => { finishPayment = resolve; }); },
  },
};
(async () => {
  const built = await esbuild.build({ entryPoints: [path.resolve(__dirname, '../src/pages/Creator/CreatorCreateBooking.jsx')],
    bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic',
    define: { 'import.meta.env': JSON.stringify({ VITE_STRIPE_PUBLISHABLE_KEY: 'pk_test_mock', DEV: false }) },
    plugins: [{ name: 'checkout-services', setup(build) {
      build.onResolve({ filter: /api\/axios$|AuthContext.helpers.js$|^@stripe\// }, args => ({ path: args.path, namespace: 'mock' }));
      build.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path: name }) => ({ contents:
        name.includes('axios') ? 'export default globalThis.__checkout.api' :
        name.includes('AuthContext') ? 'export const useAuth=()=>({user:globalThis.__checkout.user})' :
        name === '@stripe/stripe-js' ? 'export const loadStripe=()=>Promise.resolve({})' :
        'export const Elements=({children})=>children; export const CardElement=()=>null; export const useStripe=()=>globalThis.__checkout.stripe; export const useElements=()=>({getElement:()=>({})});' }));
    } }],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', built.outputFiles[0].text)(require, module, module.exports);
  const Page = module.exports.default;
  async function mount(entry = `/creator/bookings/new?booking_id=${id}`) {
    if (root) await act(() => root.unmount());
    root = createRoot(document.getElementById('root'));
    await act(async () => root.render(React.createElement(MemoryRouter, { initialEntries: [entry] }, React.createElement(Page))));
  }
  sessionStorage.setItem("booking-tool:creator", JSON.stringify({ id: "draft", reference: {
    tool: "Sketch to Image", images: [{ label: "Result", src: "data:image/webp;base64,AAAA" }]
  } }));
  await mount("/creator/bookings/new?tool_draft=draft");
  assert.match(document.body.textContent, /Sketch to Image reference for your designer/);
  await mount("/creator/bookings/new?tool_draft=expired");
  assert.match(document.body.textContent, /This reference is unavailable/);
  const submit = () => act(async () => document.querySelector('[role="dialog"] form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  await mount(`/creator/bookings/new?designer_id=designer&design_id=${id}&design_title=Linen%20shirt`);
  assert.equal(document.querySelector('h1').textContent, 'Linen shirt');
  assert.match(document.querySelector('h1').parentElement.textContent, /Booking with Linen Studio/);
  assert.equal(document.querySelector('aside input'), null);
  const button = label => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === label);
  const click = label => act(async () => button(label).click());
  await mount();
  await click('Pay Later');
  assert.equal(document.querySelector('[role="dialog"]'), null);
  await click('Continue Payment');
  await click('Cancel Booking');
  await click('Keep Booking');
  assert.equal(cancellations, 0);
  await click('Cancel Booking');
  await act(async () => {
    const yes = button('Yes, cancel booking');
    yes.click();
    yes.click();
  });
  assert.equal(cancellations, 1);
  assert.ok(button('Keep Booking').disabled);
  await act(async () => finishCancel({ data: { status: 'error' } }));
  assert.ok(button('View My Bookings'));
  await click('Retry cancellation');
  await act(async () => finishCancel({ data: { status: 'success' } }));
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.equal(confirms, 0);
  await mount();
  assert.match(document.querySelector('[role="dialog"]').textContent, /Total to pay[\s\S]*\$105\.00/);
  await submit();
  assert.equal(confirms, 1);
  assert.equal(document.querySelector('[aria-label="Close checkout"]').disabled, true);
  assert.ok(button('Cancel Booking').disabled);
  await submit();
  assert.equal(confirms, 1);
  await act(async () => finishPayment({ paymentIntent: { status: 'succeeded' } }));
  assert.equal(verifies, 1);
  assert.match(document.body.textContent, /Check payment confirmation/);
  assert.equal(button('Cancel Booking'), undefined);
  failVerify = false;
  await submit();
  assert.equal(verifies, 2);
  assert.equal(confirms, 1);
  assert.equal(document.querySelector('[role="dialog"]'), null);
  status = 'succeeded';
  await mount();
  await submit();
  assert.equal(confirms, 1, 'Refreshing a paid booking must only verify it');
  assert.equal(verifies, 3);
  await act(() => root.unmount());
  console.log('PASS: checkout resumes existing booking, blocks concurrent submits/close, retries verification without another payment, and recovers paid bookings after refresh.');
})().catch(error => { console.error(error); process.exitCode = 1; });
