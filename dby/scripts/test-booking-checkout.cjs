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
const now = new Date();
const slot = new Date(now.getFullYear(),now.getMonth()+1,12,10,0);
let deadline = new Date(+slot + 30*60000).toISOString();
const later = new Date(now.getFullYear(),now.getMonth()+1,13,10,0);
let scheduled = null;
const quote=()=>({checkoutVersion:paypalOrderId || "pi_test",baseAmount:100,connectionFee:scheduled?5:0,totalCharged:scheduled?105:100,currency:"usd"});
let rejectSlot = false;
let paypalEnabled=false, paypalOrderId, sdk, paypalCaptures=0;
let cancellations = 0, finishCancel;
let root, finishPayment, confirms = 0, verifies = 0, failVerify = true, status = 'requires_payment_method';
const user = { id: 'creator', full_name: 'Creator', email: 'creator@example.test' };
globalThis.__checkout = {
  user,
  api: {
    get: async url => ({ data: url.endsWith('/design-snapshot') ? {data:{tool_references:[{tool:"Uploaded design",images:[{label:"Result",src:"data:image/png;base64,AAAA"}]}]}} : url.endsWith('/access') ? {tier:'basic',access_cents:0,designer_level:'Bronze',fee_cents:500,discount_percent:1} : url.endsWith('/paypal/config') ? {enabled:paypalEnabled,clientId:"fixture"} : url.endsWith('/appointments') ? { slots: [
      {start:slot.toISOString(),available:true},
      {start:new Date(+slot+1800000).toISOString(),available:true},
      {start:later.toISOString(),available:true}
    ] } : url.endsWith('/payment') ? {
      booking: { id, deadline, scheduled_at:scheduled, designer_id: 'designer', agreed_price: 100, brief_text: 'Test brief', status: 'pending' },
      designerName: 'Designer', clientSecret: paypalOrderId ? null : 'pi_test_secret', paymentIntentStatus: status,
      paymentProvider:paypalOrderId?"paypal":"stripe",paypalOrderId,
      payment: quote(),
    } : { data: url.endsWith('/designers') ? [{ id: 'designer', full_name: 'Linen Studio' }] : [] } }),
    post: async (url, body) => {
      if (url.endsWith('/paypal/prepare')) {
        assert.equal(body.expected_total_cents,10000);
        assert.equal(body.checkout_version,"pi_test");
        paypalOrderId="ORDER1";
        return {data:{orderId:paypalOrderId}};
      }
      if (url.endsWith('/paypal/card')) {
        assert.equal(body.orderId,paypalOrderId);
        paypalOrderId=null;
        return {data:{status:"success"}};
      }
      if (url.endsWith('/paypal/capture')) {
        assert.deepEqual(body,{orderId:paypalOrderId,expected_total_cents:10000});
        paypalCaptures++;
        return {data:{status:"funded"}};
      }
      if (url === '/p2p-bookings/'+id+'/appointment') {
        assert.equal(body.draft_only, true);
        if (rejectSlot) throw {response:{data:{message:'Slot just taken'}}};
        scheduled = body.scheduled_at;
        if(body.extend_deadline) deadline=body.extend_deadline;
        return {data:{status:'success',payment:quote(),clientSecret:'pi_test_secret',deadline}};
      }
      if (url === `/p2p-bookings/${id}/cancel-checkout`) {
        cancellations++;
        return new Promise(resolve => { finishCancel = resolve; });
      }
      if (url === `/p2p-bookings/${id}/check-payment`) {
        assert.equal(body.checkout_version,"pi_test");
        assert.equal(body.expected_total_cents,Math.round(quote().totalCharged*100));
        return { data: { status: "success" } };
      }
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
    bundle: true, write: false, outdir: 'test-output', platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic',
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
  async function type(selector, value) {
    const input=document.querySelector(selector);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input),'value').set.call(input,value);
    await act(async()=>input.dispatchEvent(new Event('input',{bubbles:true})));
  }
  await type('input[type=number]','100');
  await type('textarea','Keep the original sleeves');
  const estimate=()=>document.querySelector('[aria-label="Estimated booking cost"]').textContent;
  assert.ok(estimate().includes('$104.00'));
  await act(async()=>document.querySelector('input[aria-label="Project Only"]').click());
  assert.ok(estimate().includes('$99.00'));
  assert.ok(!estimate().includes('Booking fee'));
  await mount('/creator/bookings/new?designer_id=designer&tool_draft=draft');
  assert.equal(document.querySelector('textarea').value,'');
  await type('textarea','Separate draft');

  await mount(`/creator/bookings/new?designer_id=designer&design_id=${id}&design_title=Linen%20shirt`);
  assert.ok(document.querySelector('input[aria-label="Project Only"]').checked);
  assert.equal(document.querySelector('textarea').value,'Keep the original sleeves');
  assert.ok(estimate().includes('$99.00'));
  await mount();
  const choice = label => document.querySelector('input[aria-label="'+label+'"]');
  const pick = label => act(async()=>choice(label).click());
  assert.ok(choice('Project Only').checked);
  await pick('Designer Appointment');
  assert.ok(button('Pay Later').disabled);
  await submit();
  assert.equal(confirms,0);
  await act(async()=>document.querySelector('button[aria-label="Next month"]').click());
  await click('12');
  const times = () => document.querySelectorAll('fieldset button[aria-pressed]:not([aria-label])');
  assert.equal(times().length,2);
  assert.equal(times()[1].disabled,true, '30 minutes must fit by the exact deadline');
  rejectSlot=true;
  await act(async()=>times()[0].click());
  assert.match(document.body.textContent,/Slot just taken/);
  assert.equal(scheduled,null);
  assert.ok(button('Pay Later').disabled);
  rejectSlot=false;
  await act(async()=>times()[0].click());
  assert.equal(scheduled,slot.toISOString());
  assert.ok(button('Pay $105.00'));
  assert.ok(times()[0].closest('[hidden]'));
  await click('Change time');
  assert.equal(times()[0].closest('[hidden]'),null);
  await click('Done');
  await click('Pay Later');
  assert.ok(choice('Designer Appointment').checked);
  assert.equal(times()[0].getAttribute('aria-pressed'),'true');
  await mount();
  assert.ok(choice('Designer Appointment').checked);
  assert.equal(times()[0].getAttribute('aria-pressed'),'true');
  await pick('Project Only');
  assert.equal(scheduled,null);
  assert.ok(button('Pay $100.00'));
  await pick('Designer Appointment');
  await click('13');
  assert.equal(scheduled,null);
  await act(async()=>document.querySelector('button[aria-label^="Extend deadline"]').click());
  assert.equal(scheduled,later.toISOString());
  assert.equal(deadline,new Date(now.getFullYear(),now.getMonth()+1,13,23,59,59,999).toISOString());
  assert.ok(button('Pay $105.00'));
  await pick('Project Only');
  assert.ok(button('Pay $100.00'));
  await click('Pay Later');
  assert.ok(choice('Project Only').checked);
  assert.ok(choice('Designer Appointment'));
  console.log('PASS: draft appointment change, exact deadline, conflict, Pay Later, refresh and Project Only without payment.');
  assert.equal(document.querySelector('[role="dialog"]'), null);
  await click('Continue Payment');
  assert.ok(document.querySelector('[role="dialog"] img[alt="Result"]'));
  const preview=document.querySelector('[role="dialog"] dialog[aria-label="Full-size booking reference"]');
  preview.showModal=()=>{preview.open=true;};
  preview.close=()=>{preview.open=false;preview.dispatchEvent(new Event("close"));};
  await act(()=>document.querySelector('[role="dialog"] [aria-label="Enlarge Result"]').click());
  assert.equal(preview.querySelector("img").src,"data:image/png;base64,AAAA");
  await act(()=>preview.querySelector("button").dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape",bubbles:true})));
  assert.ok(preview.isConnected,"Escape inside a reference must leave checkout open");
  await act(()=>preview.querySelector("button").click());
  assert.equal(preview.querySelector("img"),null);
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
  assert.match(document.querySelector('[role="dialog"]').textContent, /Total to pay[\s\S]*\$100\.00/);
  const prices = document.querySelector('[role="dialog"] dl');
  assert.deepEqual([...prices.querySelectorAll("dt")].map(n=>n.textContent), ["Agreed price"]);
  assert.equal(prices.querySelectorAll("dd").length,1);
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
  status="requires_payment_method";
  paypalEnabled=true;
  window.paypal={Buttons(options){sdk=options;return {render:async()=>{},close(){}};}};
  await mount();
  assert.equal(sdk, undefined);
  await click("PayPal");
  assert.equal(button("Pay $100.00"),undefined);
  assert.match(document.querySelector('[aria-label="Payment summary"]').textContent,/100.00/);
  assert.ok(!paypalOrderId);
  await click("Credit / debit card");
  assert.ok(button("Pay $100.00"));
  await click("PayPal");
  await act(async()=>{assert.equal(await sdk.createOrder(),"ORDER1");sdk.onCancel();});
  assert.ok(button("Cancel Booking"));
  await click("Pay Later");
  assert.equal(paypalCaptures,0);
  await mount();
  assert.ok(button("Retry PayPal payment confirmation"));
  await click("Switch to card or change appointment");
  assert.ok(button("Pay $100.00"));
  await click("PayPal");
  await act(async()=>{await sdk.createOrder();});
  await act(async()=>{await sdk.onApprove({orderID:"ORDER1"});});
  assert.equal(paypalCaptures,1);
  assert.equal(document.querySelector('[role="dialog"]'),null);
  assert.equal(confirms,1);
  console.log("PASS PayPal cancellation, Pay Later, resume, switch to card and approve");
  await act(() => root.unmount());
  console.log('PASS: checkout resumes existing booking, blocks concurrent submits/close, retries verification without another payment, and recovers paid bookings after refresh.');
})().catch(error => { console.error(error); process.exitCode = 1; });
