let staff=null,sessionOpen=false,openedAt="",openedDate="",orders=[],lines=[],barbers=[],services=[],lastOrder=null,settlementMethod="Cash";
function receiptEscape(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function buildReceipt(order,copies){
 let html="";
 for(let copy=1;copy<=copies;copy++){
  html+='<div class="receipt"><h3>SALON DE STYLES</h3><p>PROJECT GENESIS · CUSTOMER RECEIPT</p><hr>'+
   '<div class="receiptrow"><span>Order</span><b>'+receiptEscape(order.id)+'</b></div>'+
   '<div class="receiptrow"><span>Date / time</span><b>'+receiptEscape(order.date||new Date().toLocaleDateString())+' '+receiptEscape(order.time||"")+'</b></div>'+
   '<div class="receiptrow"><span>Cashier</span><b>'+receiptEscape(order.cashier)+'</b></div><hr>'+
   (order.lines||[]).map(line=>'<div class="receiptrow"><span>'+receiptEscape(line.qty)+' × '+receiptEscape(line.service)+'<br><small>'+receiptEscape(line.barber||"Unassigned")+'</small></span><b>UGX '+Number(line.price*line.qty).toLocaleString("en-UG")+'</b></div>').join("")+
   '<hr><div class="receiptrow"><span>Subtotal</span><b>UGX '+Number(order.subtotal??(Number(order.total||0)+Number(order.discount||0))).toLocaleString("en-UG")+'</b></div>'+
   (Number(order.discount||0)>0?'<div class="receiptrow"><span>Discount'+(order.discountReason?' · '+receiptEscape(order.discountReason):'')+'</span><b>- UGX '+Number(order.discount).toLocaleString("en-UG")+'</b></div>':'')+
   '<div class="receiptrow"><b>TOTAL</b><b>UGX '+Number(order.total||0).toLocaleString("en-UG")+'</b></div>'+
   '<div class="receiptrow"><span>Payment</span><b>'+receiptEscape(order.payment||"Unpaid")+'</b></div>'+
   (order.reference?'<div class="receiptrow"><span>Reference</span><b>'+receiptEscape(order.reference)+'</b></div>':'')+
   '<hr><p class="center">'+(copy===1?"ORIGINAL":"DUPLICATE COPY "+copy)+'</p><p class="center">Thank you for choosing Salon de Styles</p></div>';
 }
 return html;
}