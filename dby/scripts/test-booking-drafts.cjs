const test = require("node:test");
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");

test("separate booking references preserve their source and never reopen a checkout",async()=>{
  const {saveBookingReference,readBookingReference,removeBookingReference,recentReferences,scheduleStorageKey}
    = await import("../src/components/bookingDrafts.js");
  const dom=new JSDOM("",{url:"https://example.test/"});
  global.window=dom.window;
  global.sessionStorage=window.sessionStorage;
  try {
    const first={tool:"Technical Pack",images:[]};
    const second={tool:"Gallery",images:[]};
    sessionStorage.setItem("booking-tool:a",JSON.stringify({id:"legacy",reference:first}));
    const a=saveBookingReference("a",first);
    const b=saveBookingReference("a",second,"/creator/bookings/new?designer_id=d&design_id=x&booking_id=old");
    const id=href=>new URL(href,window.location.origin).searchParams.get("tool_draft");
    assert.match(b,/designer_id=d&design_id=x/);
    assert.doesNotMatch(b,/booking_id/);
    assert.deepEqual(readBookingReference("a",id(a)),first);
    assert.deepEqual(readBookingReference("a",id(b)),second);
    assert.equal(readBookingReference("b",id(a)),null);
    assert.deepEqual(recentReferences("b"),[]);
    assert.equal(recentReferences("a").length,2);
    const key=scheduleStorageKey("a","tool:"+id(b));
    sessionStorage.setItem(key,"{}");
    removeBookingReference("a",id(b));
    assert.equal(sessionStorage.getItem(key),null);
    assert.deepEqual(recentReferences("a").map(row=>row.href),[a]);
    assert.deepEqual(readBookingReference("a","legacy"),first);
    assert.throws(()=>saveBookingReference("a",first,"/admin"));
    assert.throws(()=>saveBookingReference("a",{tool:"large",images:["x".repeat(5000000)]}),{name:"QuotaExceededError"});
    assert.deepEqual(readBookingReference("a",id(a)),first);
  } finally {dom.window.close();delete global.window;delete global.sessionStorage;}
});

test("quotes use cents and apply the threshold, access fee and appointment fee separately",async()=>{
  const {estimateBooking}=await import("../src/components/bookingEstimate.js");
  const t={tier:"pro",fee_cents:500,access_cents:5000,discount_percent:4};
  assert.equal(estimateBooking(t,"100.13","none").totalCharged,146.12);
  assert.equal(estimateBooking(t,"100.13","").totalCharged,151.12);
  assert.equal(estimateBooking({...t,unlock_pending:true},100,"none"),null);
  assert.equal(estimateBooking(t,-1,"none"),null);
  const plan={...t,tier:"enterprise",access_cents:0};
  assert.equal(estimateBooking(plan,10000,"none"),null);
  plan.enterprise_discount={minimum_cents:1000000,percent:35};
  assert.equal(estimateBooking(plan,9999.99,"none").discount,0);
  assert.equal(estimateBooking(plan,10000,"none").totalCharged,6500);
});
