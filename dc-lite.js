/* 孔門男團：把 Claude Design 的 .dc.html 畫面在一般網頁裡跑起來的小型執行器 */
(function () {
  'use strict';
  var SVGNS = 'http://www.w3.org/2000/svg';
  var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;

  function lookup(path, scope) {
    path = String(path).trim();
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (path === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    var q = path.match(/^(['"])(.*)\1$/);
    if (q) return q[2];
    var parts = path.split('.');
    var v;
    for (var s = scope; s; s = s.parent) {
      if (s.vars && Object.prototype.hasOwnProperty.call(s.vars, parts[0])) { v = s.vars[parts[0]]; break; }
    }
    for (var i = 1; i < parts.length; i++) {
      if (v == null) return undefined;
      v = v[parts[i]];
    }
    return v;
  }
  function whole(str) {
    var m = String(str || '').match(/^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/);
    return m ? m[1] : null;
  }
  function interp(str, scope) {
    return String(str).replace(HOLE, function (_, p) {
      var v = lookup(p, scope);
      return v == null ? '' : String(v);
    });
  }

  function renderChildren(tpl, scope, out, ctx) {
    var kids = tpl.childNodes;
    for (var i = 0; i < kids.length; i++) renderNode(kids[i], scope, out, ctx);
  }

  function renderNode(n, scope, out, ctx) {
    if (n.nodeType === 3) { out.appendChild(document.createTextNode(interp(n.nodeValue, scope))); return; }
    if (n.nodeType !== 1) return;
    var tag = n.localName;
    if (tag === 'helmet' || tag === 'script') return;
    if (tag === 'sc-if') {
      var p = whole(n.getAttribute('value'));
      if (p != null && lookup(p, scope)) renderChildren(n, scope, out, ctx);
      return;
    }
    if (tag === 'sc-for') {
      var list = lookup(whole(n.getAttribute('list')) || '', scope) || [];
      var as = n.getAttribute('as') || 'item';
      for (var i = 0; i < list.length; i++) {
        var vars = {}; vars[as] = list[i]; vars.$index = i;
        renderChildren(n, { vars: vars, parent: scope }, out, ctx);
      }
      return;
    }
    if (tag === 'dc-import') {
      var child = ctx.importChild(n.getAttribute('name'));
      if (child) out.appendChild(child);
      return;
    }
    var el = n.namespaceURI === SVGNS ? document.createElementNS(SVGNS, n.tagName) : document.createElement(tag);
    var attrs = n.attributes;
    for (var a = 0; a < attrs.length; a++) {
      var name = attrs[a].name, val = attrs[a].value;
      if (name.indexOf('hint-') === 0) continue;
      if (/^on[a-z]/i.test(name)) {
        var hp = whole(val);
        var fn = hp ? lookup(hp, scope) : null;
        if (typeof fn === 'function') {
          var type = name.slice(2).toLowerCase();
          if (type === 'change') type = 'input';
          (el.__h || (el.__h = {}))[type] = fn;
        }
        continue;
      }
      var wp = whole(val);
      var v = wp != null ? lookup(wp, scope) : interp(val, scope);
      if (v == null || v === false) continue;
      if (name === 'value' && tag === 'input') el.__value = String(v);
      el.setAttribute(name, String(v));
    }
    renderChildren(n, scope, el, ctx);
    out.appendChild(el);
  }

  function bind(el) {
    if (el.__h) {
      if (!el.__bound) el.__bound = {};
      Object.keys(el.__h).forEach(function (type) {
        if (el.__bound[type]) return;
        el.__bound[type] = true;
        el.addEventListener(type, function (ev) {
          var f = el.__h && el.__h[type];
          if (f) f(ev);
        });
      });
    }
    if (el.__value != null && el.value !== el.__value && document.activeElement !== el) el.value = el.__value;
  }
  function bindTree(node) {
    if (node.nodeType !== 1) return;
    bind(node);
    var kids = node.children;
    for (var i = 0; i < kids.length; i++) bindTree(kids[i]);
  }
  function same(a, b) {
    if (a.nodeType !== b.nodeType) return false;
    if (a.nodeType !== 1) return true;
    return a.namespaceURI === b.namespaceURI && a.tagName === b.tagName;
  }
  function patch(o, n) {
    if (o.nodeType === 3) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
    if (o.nodeType !== 1) return;
    var i, na = n.attributes, oa = o.attributes;
    for (i = 0; i < na.length; i++) {
      if (o.getAttribute(na[i].name) !== na[i].value) o.setAttribute(na[i].name, na[i].value);
    }
    for (i = oa.length - 1; i >= 0; i--) {
      if (!n.hasAttribute(oa[i].name)) o.removeAttribute(oa[i].name);
    }
    o.__h = n.__h;
    o.__value = n.__value;
    bind(o);
    morph(o, n);
  }
  function morph(oldP, newP) {
    var oldKids = Array.prototype.slice.call(oldP.childNodes);
    var newKids = Array.prototype.slice.call(newP.childNodes);
    for (var i = 0; i < newKids.length; i++) {
      var nn = newKids[i], on = oldKids[i];
      if (!on) { oldP.appendChild(nn); bindTree(nn); }
      else if (same(on, nn)) patch(on, nn);
      else { oldP.replaceChild(nn, on); bindTree(nn); }
    }
    for (var j = newKids.length; j < oldKids.length; j++) oldP.removeChild(oldKids[j]);
  }

  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (u, cb) {
    var part = typeof u === 'function' ? u(this.state, this.props) : u;
    this.state = Object.assign({}, this.state, part || {});
    if (this.__host) this.__host.schedule(cb);
  };
  DCLogic.prototype.forceUpdate = function (cb) { if (this.__host) this.__host.schedule(cb); };

  var cache = {};
  function load(name) {
    if (cache[name]) return cache[name];
    var src = (window.DC_FILES || {})[name];
    if (!src) throw new Error('找不到畫面檔：' + name);
    var doc = new DOMParser().parseFromString(src, 'text/html');
    var xdc = doc.querySelector('x-dc');
    var helmet = xdc.querySelector('helmet');
    if (helmet) {
      helmet.querySelectorAll('style').forEach(function (s) {
        var st = document.createElement('style');
        st.textContent = s.textContent;
        document.head.appendChild(st);
      });
    }
    var script = doc.querySelector('script[data-dc-script]');
    var props = {};
    try {
      var decl = JSON.parse(script.getAttribute('data-props') || '{}');
      Object.keys(decl).forEach(function (k) { if (k.charAt(0) !== '$' && decl[k] && 'default' in decl[k]) props[k] = decl[k]['default']; });
    } catch (e) {}
    var Comp = new Function('DCLogic', script.textContent + '\n;return Component;')(DCLogic);
    cache[name] = { tpl: xdc, Comp: Comp, props: props };
    return cache[name];
  }

  function mount(name, container, opts) {
    opts = opts || {};
    var def = load(name);
    var inst = new def.Comp(Object.assign({}, def.props, opts.props || {}));
    if (opts.onCreate) opts.onCreate(inst);
    var pending = false, cbs = [];
    var ctx = {
      importChild: function (childName) {
        var wrap = document.createElement('div');
        mountStatic(childName, wrap);
        return wrap;
      }
    };
    function render() {
      var vals = inst.renderVals ? (inst.renderVals() || {}) : {};
      if (opts.extra) Object.assign(vals, opts.extra(inst));
      var frag = document.createElement('div');
      renderChildren(def.tpl, { vars: vals, parent: null }, frag, ctx);
      morph(container, frag);
      if (opts.afterRender) opts.afterRender(inst);
    }
    inst.__host = {
      schedule: function (cb) {
        if (cb) cbs.push(cb);
        if (pending) return;
        pending = true;
        Promise.resolve().then(function () {
          pending = false;
          render();
          if (inst.componentDidUpdate) inst.componentDidUpdate();
          var list = cbs; cbs = [];
          list.forEach(function (f) { try { f(); } catch (e) {} });
        });
      }
    };
    render();
    bindTree(container);
    if (inst.componentDidMount) inst.componentDidMount();
    return inst;
  }

  function mountStatic(name, container) {
    var def = load(name);
    var inst = new def.Comp(def.props);
    var vals = inst.renderVals ? (inst.renderVals() || {}) : {};
    renderChildren(def.tpl, { vars: vals, parent: null }, container, { importChild: function () { return null; } });
  }

  window.DCLite = { mount: mount };
})();
