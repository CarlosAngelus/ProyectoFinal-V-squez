(() => {
  const state = {
    rates: { CLP: 1, USD: 0.001, EUR: 0.00095, ARS: 0.98 },
    lastUpdate: null,
    history: []
  };

  const $app = () => document.getElementById("app");
  const el = (tag, attrs={}, children=[]) => {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([k,v]) => {
      if(k === "class") node.className = v;
      else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
      else if (k === "html") node.innerHTML = v;
      else node.setAttribute(k, v);
    });
    children.forEach(c => node.append(c));
    return node;
  };
  const uid = () => Math.random().toString(36).slice(2);
  const toast = (text) => Toastify({ text, duration: 2500, gravity:"top", position:"right", close:true }).showToast();
  const fmt = (n, curr) => new Intl.NumberFormat("es-CL", { style:"currency", currency: curr }).format(n);

  // Persistencia
  const save = () => localStorage.setItem("pfv.conv.history", JSON.stringify(state.history));
  const load = () => { state.history = JSON.parse(localStorage.getItem("pfv.conv.history") || "[]"); };

  // ---------- Datos remotos (JSON) ----------
  async function fetchRates(){
    try{
      const res = await fetch("data/rates.json");
      if(!res.ok) throw new Error("HTTP " + res.status);
      const j = await res.json();
      state.rates = j.rates;
      state.lastUpdate = j.lastUpdate;
    }catch(e){
      console.warn("Fallo al cargar rates.json, usando fallback", e);
      state.lastUpdate = new Date().toISOString();
    }
  }

  // ---------- Conversión ----------
  function convert(amount, from, to){
    const rf = state.rates[from];
    const rt = state.rates[to];
    if(!rf || !rt) throw new Error("Moneda no soportada");
    // Convertimos primero a una base común (CLP) y luego a destino jeje
    const baseInCLP = amount / rf;
    return baseInCLP * rt;
  }

  function render(){
    const c = el("div", {class:"container"}, [
      el("section", {class:"card"}, [
        el("h2", {html:"Convertir"}),
        el("p", {html:`Tasas simuladas cargadas desde <code>data/rates.json</code>. Última actualización: <strong>${state.lastUpdate || "—"}</strong>`}),
        formWidget(),
        el("div", {id:"result", class:"result", html:"—"}),
      ]),
      el("section", {class:"card"}, [
        el("div", {class:"row"}, [
          el("h3", {html:"Historial de conversiones"}),
          el("span", {class:"row", style:"margin-left:auto; gap:8px"}, [
            el("button", {class:"btn", onclick: exportCSV}, ["Exportar CSV"]),
            el("button", {class:"btn", onclick: clearHistory}, ["Limpiar"]),
          ])
        ]),
        historyTable()
      ])
    ]);
    $app().replaceChildren(c);
  }

  function currencySelect(id, value){
    const opts = Object.keys(state.rates).map(code => el("option", { value: code, html: code }));
    const s = el("select", { id, class:"", }, opts);
    s.value = value;
    return s;
  }

  function formWidget(){
    const from = currencySelect("from", "CLP");
    const to = currencySelect("to", "USD");
    const amount = el("input", { id:"amount", type:"number", min:"0", step:"0.01", value:"10000" });
    const btnSwap = el("button", { class:"btn", onclick: () => {
      const a = from.value; from.value = to.value; to.value = a; 
      toast("Monedas invertidas");
    }}, ["↔️"]);
    const btnConvert = el("button", { class:"btn primary", onclick: () => {
      const val = parseFloat(amount.value);
      if(isNaN(val) || val <= 0){
        Swal.fire("Monto inválido", "Ingresa un número mayor que 0.", "warning");
        return;
      }
      try{
        const res = convert(val, from.value, to.value);
        document.getElementById("result").innerHTML = `${fmt(val, from.value)} = <strong>${fmt(res, to.value)}</strong>`;
        pushHistory({ from: from.value, to: to.value, amount: val, result: res });
        renderHistoryBody();
      }catch(e){
        Swal.fire("Error", e.message, "error");
      }
    }}, ["Convertir"]);

    return el("div", {class:"row"}, [
      el("label", {html:"Desde:"}), from,
      el("label", {html:"Hacia:"}), to,
      el("label", {html:"Monto:"}), amount,
      btnSwap, btnConvert
    ]);
  }

  function pushHistory({from, to, amount, result}){
    state.history.unshift({ id: uid(), from, to, amount, result, when: Date.now() });
    state.history = state.history.slice(0, 20);
    save();
  }

  function historyTable(){
    return el("table", {class:"table"}, [
      el("thead", {}, [
        el("tr", {}, [
          el("th", {html:"Fecha"}),
          el("th", {html:"Desde"}),
          el("th", {html:"Hacia"}),
          el("th", {html:"Monto"}),
          el("th", {html:"Resultado"}),
        ])
      ]),
      el("tbody", {id:"histBody"})
    ]);
  }

  function renderHistoryBody(){
    const tbody = document.getElementById("histBody");
    if(!tbody) return;
    tbody.replaceChildren(...state.history.map(h => el("tr", {}, [
      el("td", {html:new Date(h.when).toLocaleString()}),
      el("td", {html:`${h.from}`}),
      el("td", {html:`${h.to}`}),
      el("td", {html:`${h.amount}`}),
      el("td", {html:`${h.result.toFixed(4)}`})
    ])));
  }

  function exportCSV(){
    if(!state.history.length){ toast("No hay historial para exportar"); return; }
    const header = ["id","fecha","desde","hacia","monto","resultado"];
    const rows = state.history.map(h => [h.id, new Date(h.when).toISOString(), h.from, h.to, h.amount, h.result]);
    const csv = [header, ...rows].map(r => r.map(x => `"${String(x).replace(/"/g,'""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], {type:"text/csv;charset=utf-8"});
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "historial_conversiones.csv";
    a.click();
  }

  function clearHistory(){
    if(!state.history.length){ toast("Historial vacío"); return; }
    Swal.fire({
      title:"¿Borrar historial?",
      text:"Esta acción no se puede deshacer.",
      icon:"warning",
      showCancelButton:true,
      confirmButtonText:"Sí, borrar"
    }).then(r => {
      if(r.isConfirmed){
        state.history = [];
        save(); renderHistoryBody();
        toast("Historial borrado");
      }
    });
  }

  async function boot(){
    load();
    await fetchRates();
    render();
    renderHistoryBody();
  }

  document.addEventListener("DOMContentLoaded", boot);
})();



