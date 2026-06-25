/**
 * API Cartographer - DevTools Panel Script
 * Manages state, network sniffer, static scan, SVG rendering, replayer, schema drift, and security audit.
 */

// Global State
const state = {
  dynamicRoutes: new Map(), // key: "METHOD:path" -> endpoint data
  staticRoutes: new Map(),  // key: "path" -> static endpoint data
  swaggerSchema: null,      // Parsed OpenAPI/Swagger JSON
  selectedRouteKey: null,   // Current selected "METHOD:path" or "path"
  activeTab: 'tab-visual-map',
  zoom: 1,
  graphCenter: { x: 0, y: 0 },
  drifts: [],
  leaks: []
};

// DOM Elements
const el = {
  btnScanStatic: document.getElementById('btn-scan-static'),
  inputSwaggerFile: document.getElementById('input-swagger-file'),
  swaggerStatusText: document.getElementById('swagger-status-text'),
  btnClearLogs: document.getElementById('btn-clear-logs'),
  
  routeSearch: document.getElementById('route-search'),
  dynamicList: document.getElementById('dynamic-list'),
  staticList: document.getElementById('static-list'),
  
  tabBtns: document.querySelectorAll('.tab-nav .tab-btn'),
  tabPanes: document.querySelectorAll('.tab-panes .tab-pane'),
  auditBadge: document.getElementById('audit-badge'),
  
  // Graph SVG
  svg: document.getElementById('visual-graph-svg'),
  graphGroup: document.getElementById('graph-group'),
  btnZoomIn: document.getElementById('btn-zoom-in'),
  btnZoomOut: document.getElementById('btn-zoom-out'),
  btnZoomFit: document.getElementById('btn-zoom-fit'),
  
  // Playground
  playMethod: document.getElementById('play-method'),
  playUrl: document.getElementById('play-url'),
  btnPlaySend: document.getElementById('btn-play-send'),
  playBody: document.getElementById('play-body-content'),
  playHeadersTable: document.getElementById('play-headers-table').querySelector('tbody'),
  playParamsTable: document.getElementById('play-params-table').querySelector('tbody'),
  btnAddHeader: document.getElementById('btn-add-header'),
  btnAddParam: document.getElementById('btn-add-param'),
  responseStatus: document.getElementById('response-status'),
  responseMeta: document.getElementById('response-meta'),
  responseBody: document.getElementById('response-body-pre').querySelector('code'),
  playgroundSubtabs: document.querySelectorAll('[data-subtab]'),
  subtabPanes: document.querySelectorAll('.sub-tab-panes .sub-tab-pane'),
  
  // Audits
  driftAlerts: document.getElementById('drift-alerts-container'),
  securityAlerts: document.getElementById('security-alerts-container'),
  
  // Export
  exportTextarea: document.getElementById('export-textarea'),
  btnExportCopy: document.getElementById('btn-export-copy'),
  btnExportDownload: document.getElementById('btn-export-download'),
  
  // Details Right Sidebar
  detailPanelEmpty: document.getElementById('detail-panel-empty'),
  detailPanelContent: document.getElementById('detail-panel-content'),
  detailMethod: document.getElementById('detail-method'),
  detailPath: document.getElementById('detail-path'),
  detailOrigin: document.getElementById('detail-origin'),
  detailTime: document.getElementById('detail-time'),
  sdkCodeDisplay: document.getElementById('sdk-code-display').querySelector('code'),
  btnSdkCopy: document.getElementById('btn-sdk-copy'),
  mockCodeDisplay: document.getElementById('mock-code-display').querySelector('code'),
  btnMockCopy: document.getElementById('btn-mock-copy'),
  sdkTabs: document.querySelectorAll('[data-sdk]')
};

// Initialize Application
function init() {
  setupEventListeners();
  startNetworkSniffer();
  updateOpenAPISpec();
  
  // Center initial canvas size
  recalculateGraphCenter();
}

function recalculateGraphCenter() {
  if (el.svg) {
    const rect = el.svg.getBoundingClientRect();
    state.graphCenter = { x: rect.width / 2, y: rect.height / 2 };
  }
}

// -------------------------------------------------------------
// EVENT LISTENERS
// -------------------------------------------------------------
function setupEventListeners() {
  // Tab Switchers
  el.tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      el.tabBtns.forEach(b => b.classList.remove('active'));
      el.tabPanes.forEach(p => p.classList.remove('active'));
      
      btn.classList.add('active');
      const paneId = btn.getAttribute('data-tab');
      document.getElementById(paneId).classList.add('active');
      state.activeTab = paneId;
      
      if (paneId === 'tab-visual-map') {
        recalculateGraphCenter();
        renderVisualGraph();
      }
    });
  });

  // Handle panel resizing
  window.addEventListener('resize', () => {
    recalculateGraphCenter();
    if (state.activeTab === 'tab-visual-map') {
      renderVisualGraph();
    }
  });

  // Playground Subtabs
  el.playgroundSubtabs.forEach(btn => {
    btn.addEventListener('click', () => {
      el.playgroundSubtabs.forEach(b => b.classList.remove('active'));
      el.subtabPanes.forEach(p => p.classList.remove('active'));
      
      btn.classList.add('active');
      const targetId = btn.getAttribute('data-subtab');
      document.getElementById(targetId).classList.add('active');
    });
  });

  // Search input filter
  el.routeSearch.addEventListener('input', () => {
    filterCatalogue();
  });

  // Scan Static Resources
  el.btnScanStatic.addEventListener('click', scanPageSource);

  // Clear Logs
  el.btnClearLogs.addEventListener('click', clearLogs);

  // Swagger File Loader
  el.inputSwaggerFile.addEventListener('change', handleSwaggerUpload);

  // Zoom controls
  el.btnZoomIn.addEventListener('click', () => adjustZoom(1.2));
  el.btnZoomOut.addEventListener('click', () => adjustZoom(0.8));
  el.btnZoomFit.addEventListener('click', resetZoom);

  // Playground Add KV buttons
  el.btnAddHeader.addEventListener('click', () => addKVRow(el.playHeadersTable, '', ''));
  el.btnAddParam.addEventListener('click', () => addKVRow(el.playParamsTable, '', ''));

  // Playground Send Button
  el.btnPlaySend.addEventListener('click', triggerPlaygroundSend);

  // Copy/Download Exports
  el.btnExportCopy.addEventListener('click', () => copyToClipboard(el.exportTextarea.value, 'Spec copied to clipboard.'));
  el.btnExportDownload.addEventListener('click', downloadYAML);

  // Copy Detail Elements
  el.btnSdkCopy.addEventListener('click', () => copyToClipboard(el.sdkCodeDisplay.textContent, 'SDK code copied.'));
  el.btnMockCopy.addEventListener('click', () => copyToClipboard(el.mockCodeDisplay.textContent, 'Mock code copied.'));

  // Detail SDK Tabs
  el.sdkTabs.forEach(btn => {
    btn.addEventListener('click', () => {
      el.sdkTabs.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      updateSDKDisplays();
    });
  });
}

// -------------------------------------------------------------
// DYNAMIC TRAFFIC SNIFFER (NETWORK LISTENER)
// -------------------------------------------------------------
function startNetworkSniffer() {
  if (typeof chrome !== 'undefined' && chrome.devtools && chrome.devtools.network) {
    chrome.devtools.network.onRequestFinished.addListener((request) => {
      // Filter for Fetch / XHR / REST traffic
      const resourceType = request._resourceType || '';
      const isFetchXHR = resourceType === 'fetch' || resourceType === 'xhr' || 
                         request.request.url.includes('/api/') || 
                         request.request.headers.some(h => h.name.toLowerCase() === 'accept' && h.value.includes('json'));

      if (!isFetchXHR) return;

      const parsedUrl = new URL(request.request.url);
      const path = parsedUrl.pathname;
      const method = request.request.method;
      const key = `${method}:${path}`;

      // Retrieve HTTP payloads
      request.getContent((content, encoding) => {
        let responseJson = null;
        try {
          responseJson = JSON.parse(content);
        } catch (e) {
          responseJson = content; // fall back to plain text
        }

        const endpointData = {
          method,
          path,
          url: request.request.url,
          headers: request.request.headers,
          queryParams: request.request.queryString,
          body: request.request.postData ? request.request.postData.text : null,
          responseBody: responseJson,
          responseHeaders: request.response.headers,
          responseStatus: request.response.status,
          time: new Date().toLocaleTimeString()
        };

        state.dynamicRoutes.set(key, endpointData);
        
        // Audit checks
        auditSchemaDrift(key, endpointData);
        auditSecurityLeaks(key, endpointData);
        
        // Refresh Interfaces
        updateCatalogue();
        renderVisualGraph();
        updateOpenAPISpec();
      });
    });
  }
}

// -------------------------------------------------------------
// STATIC SCAN ENGINE (AST / REGEX PAGE RESOURCES)
// -------------------------------------------------------------
function scanPageSource() {
  if (typeof chrome === 'undefined' || !chrome.devtools || !chrome.devtools.inspectedWindow) {
    alert("DevTools APIs not available outside extension context.");
    return;
  }

  el.btnScanStatic.textContent = "Scanning...";
  el.btnScanStatic.disabled = true;

  chrome.devtools.inspectedWindow.getResources((resources) => {
    let pendingScans = 0;
    
    // Filter for javascript source files
    const scripts = resources.filter(res => {
      const url = res.url.toLowerCase();
      return url.endsWith('.js') || url.endsWith('.ts') || url.includes('js');
    });

    if (scripts.length === 0) {
      el.btnScanStatic.textContent = "Scan Page Source";
      el.btnScanStatic.disabled = false;
      alert("No JS source bundles detected on this page.");
      return;
    }

    scripts.forEach(res => {
      pendingScans++;
      res.getContent((content) => {
        try {
          if (content) {
            parseScriptRoutes(content, res.url);
          }
        } catch (err) {
          console.error("Failed to parse resource content: ", res.url, err);
        }
        pendingScans--;
        if (pendingScans === 0) {
          el.btnScanStatic.textContent = "Scan Page Source";
          el.btnScanStatic.disabled = false;
          updateCatalogue();
          renderVisualGraph();
          updateOpenAPISpec();
        }
      });
    });
  });
}

function parseScriptRoutes(code, fileUrl) {
  // Regex heuristics to find standard relative routes or API calls
  const routeRegex = /['"`](\/(?:api|v1|v2|v3|endpoints?)\/[a-zA-Z0-9_\-./]+)['"`]/g;
  let match;
  while ((match = routeRegex.exec(code)) !== null) {
    const path = match[1];
    if (path.length > 5 && !path.includes('//')) {
      const fileName = fileUrl.split('/').pop() || fileUrl;
      state.staticRoutes.set(path, {
        path,
        method: 'GET', // Assumed default static method
        sourceFile: fileName,
        fullUrl: fileUrl
      });
    }
  }
}

// -------------------------------------------------------------
// SECURITY LEAKS & AUDIT ENGINES
// -------------------------------------------------------------
function auditSchemaDrift(key, data) {
  if (!state.swaggerSchema) return;

  const paths = state.swaggerSchema.paths || {};
  let matchedPathPattern = null;
  const pathParts = data.path.split('/');
  
  for (const pattern of Object.keys(paths)) {
    const patternParts = pattern.split('/');
    if (patternParts.length !== pathParts.length) continue;
    
    let match = true;
    for (let i = 0; i < patternParts.length; i++) {
      if (patternParts[i].startsWith('{') && patternParts[i].endsWith('}')) {
        continue; // Dynamic ID match
      }
      if (patternParts[i] !== pathParts[i]) {
        match = false;
        break;
      }
    }
    if (match) {
      matchedPathPattern = pattern;
      break;
    }
  }

  if (!matchedPathPattern) return;

  const specMethod = paths[matchedPathPattern][data.method.toLowerCase()];
  if (!specMethod) {
    addDriftAlert(data.path, data.method, `Method ${data.method} is not documented in Swagger spec.`);
    return;
  }

  const responses = specMethod.responses || {};
  const expectedResponse = responses[data.responseStatus] || responses['200'] || responses['default'];
  
  if (!expectedResponse) return;

  // Perform schema validation on response
  if (expectedResponse.content && expectedResponse.content['application/json'] && expectedResponse.content['application/json'].schema) {
    const specSchema = expectedResponse.content['application/json'].schema;
    validateJsonSchema(data.path, data.method, data.responseBody, specSchema);
  }
}

function validateJsonSchema(path, method, body, schema) {
  const initialDriftsCount = state.drifts.length;

  if (schema.type === 'object' && (body === null || typeof body !== 'object')) {
    state.drifts.push({ path, method, issue: `Response payload type mismatch: expected object schema, got ${typeof body}` });
    renderDriftAlerts();
    return;
  }

  // Recursive schema validator
  function validate(val, sch, prefix = '') {
    if (sch.type === 'object' && sch.properties) {
      if (val === null || typeof val !== 'object') {
        state.drifts.push({ path, method, issue: `Field '${prefix}' is expected to be object, got ${val === null ? 'null' : typeof val}.` });
        return;
      }
      // Check required fields
      if (sch.required) {
        sch.required.forEach(reqKey => {
          if (!(reqKey in val)) {
            state.drifts.push({ path, method, issue: `Required field '${prefix ? prefix + '.' : ''}${reqKey}' is missing.` });
          }
        });
      }
      // Validate child keys
      Object.keys(val).forEach(key => {
        if (key in sch.properties) {
          validate(val[key], sch.properties[key], `${prefix ? prefix + '.' : ''}${key}`);
        }
      });
    } else if (sch.type === 'array' && sch.items) {
      if (!Array.isArray(val)) {
        state.drifts.push({ path, method, issue: `Field '${prefix}' is expected to be array, got ${typeof val}.` });
        return;
      }
      val.forEach((item, index) => {
        validate(item, sch.items, `${prefix}[${index}]`);
      });
    } else {
      // Validate primitive types
      const valType = typeof val;
      let expectedType = sch.type;
      if (expectedType === 'integer') expectedType = 'number';
      
      if (val !== null && valType !== expectedType) {
        state.drifts.push({ path, method, issue: `Type mismatch on '${prefix}': expected ${sch.type}, got ${valType}.` });
      }
    }
  }

  validate(body, schema);
  
  if (state.drifts.length > initialDriftsCount) {
    renderDriftAlerts();
  }
}

function auditSecurityLeaks(key, data) {
  const jsonString = JSON.stringify(data.responseBody).toLowerCase();
  const path = data.path;
  const method = data.method;
  
  const patterns = {
    AWS_KEY: { regex: /([^a-z0-9/+=])(akia[a-z0-9]{16})([^a-z0-9/+=])/i, desc: "Potential AWS Access Key ID exposed in API response payload." },
    STRIPE_KEY: { regex: /sk_live_[0-9a-zA-Z]{24}/i, desc: "Potential live Stripe Secret Key exposed." },
    JWT_EXPOSURE: { regex: /ey[a-zA-Z0-9_-]{10,}\.ey[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}/, desc: "Bearer JWT Authentication token found inside response payload body." },
    CRED_IN_URL: { regex: /(password|passwd|secret|apikey)=[^&]+/i, desc: "Sensitive parameters found in plain-text query parameters." },
    DB_PASSWORD: { regex: /(db_password|dbpass|db_pass|database_password)\s*[:=]\s*['"][^'"]+['"]/i, desc: "Internal database credentials detected in response payload." }
  };

  Object.keys(patterns).forEach(type => {
    let matches = false;
    if (type === 'CRED_IN_URL') {
      matches = patterns[type].regex.test(data.url);
    } else {
      matches = patterns[type].regex.test(jsonString);
    }
    
    if (matches) {
      state.leaks.push({ path, method, type, issue: patterns[type].desc });
      renderSecurityAlerts();
    }
  });

  // Excessive Data Leakage Detection
  if (data.responseBody && typeof data.responseBody === 'object') {
    const keysCount = Object.keys(data.responseBody).length;
    if (keysCount > 25) {
      state.leaks.push({
        path,
        method,
        type: 'EXCESSIVE_FIELDS',
        issue: `Endpoint returned a bloated object (${keysCount} properties). Consider pruning payload parameters to minimize surface leakage.`
      });
      renderSecurityAlerts();
    }
  }
}

function addDriftAlert(path, method, issue) {
  state.drifts.push({ path, method, issue });
  renderDriftAlerts();
}

function renderDriftAlerts() {
  if (state.drifts.length === 0) {
    el.driftAlerts.innerHTML = `<div class="audit-empty-msg">No schema validation issues detected. Load a Swagger spec above to initiate audit audits.</div>`;
    return;
  }
  
  el.driftAlerts.innerHTML = state.drifts.map(alert => `
    <div class="alert-item danger">
      <div class="alert-icon">⚠</div>
      <div class="alert-body">
        <div class="alert-title">${alert.method} ${alert.path}</div>
        <div class="alert-desc">${alert.issue}</div>
      </div>
    </div>
  `).join('');
  
  updateAuditBadge();
}

function renderSecurityAlerts() {
  if (state.leaks.length === 0) {
    el.securityAlerts.innerHTML = `<div class="audit-empty-msg">No sensitive leaks detected. Browsing active tabs will audit traffic continuously.</div>`;
    return;
  }
  
  el.securityAlerts.innerHTML = state.leaks.map(alert => `
    <div class="alert-item warning">
      <div class="alert-icon">⚡</div>
      <div class="alert-body">
        <div class="alert-title">${alert.method} ${alert.path} [${alert.type}]</div>
        <div class="alert-desc">${alert.issue}</div>
      </div>
    </div>
  `).join('');
  
  updateAuditBadge();
}

function updateAuditBadge() {
  const total = state.drifts.length + state.leaks.length;
  if (total > 0) {
    el.auditBadge.textContent = total;
    el.auditBadge.classList.remove('hidden');
  } else {
    el.auditBadge.classList.add('hidden');
  }
}

// -------------------------------------------------------------
// SWAGGER FILE HANDLER
// -------------------------------------------------------------
function handleSwaggerUpload(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      state.swaggerSchema = JSON.parse(evt.target.result);
      el.swaggerStatusText.textContent = `${file.name.slice(0, 15)}... (Parsed)`;
      el.swaggerStatusText.style.color = 'var(--color-success)';
      
      // Validate current requests against newly loaded schema
      state.drifts = [];
      state.dynamicRoutes.forEach((val, key) => {
        auditSchemaDrift(key, val);
      });
    } catch (err) {
      alert("Invalid JSON format in Swagger file.");
      el.swaggerStatusText.textContent = "Failed to parse JSON";
      el.swaggerStatusText.style.color = 'var(--color-danger)';
    }
  };
  reader.readAsText(file);
}

// -------------------------------------------------------------
// UI RENDERERS (SIDEBAR CATALOGUE)
// -------------------------------------------------------------
function updateCatalogue() {
  const searchFilter = el.routeSearch.value.toLowerCase();
  
  // 1. Render Dynamic list
  if (state.dynamicRoutes.size === 0) {
    el.dynamicList.innerHTML = `<li class="empty-list-msg">No traffic captured yet. Perform actions on the page.</li>`;
  } else {
    let dynamicHtml = '';
    state.dynamicRoutes.forEach((route, key) => {
      if (route.path.toLowerCase().includes(searchFilter) || route.method.toLowerCase().includes(searchFilter)) {
        const activeClass = state.selectedRouteKey === key ? 'class="active"' : '';
        dynamicHtml += `
          <li data-key="${key}" ${activeClass}>
            <span class="badge badge-method ${route.method}">${route.method}</span>
            <span class="route-path" title="${route.path}">${route.path}</span>
          </li>
        `;
      }
    });
    el.dynamicList.innerHTML = dynamicHtml || `<li class="empty-list-msg">No matching captured routes</li>`;
  }

  // 2. Render Static list
  if (state.staticRoutes.size === 0) {
    el.staticList.innerHTML = `<li class="empty-list-msg">Click 'Scan Page Source' to crawl.</li>`;
  } else {
    let staticHtml = '';
    state.staticRoutes.forEach((route, path) => {
      if (path.toLowerCase().includes(searchFilter)) {
        const key = `STATIC:${path}`;
        const activeClass = state.selectedRouteKey === key ? 'class="active"' : '';
        staticHtml += `
          <li data-key="${key}" ${activeClass}>
            <span class="badge badge-method GET">GET</span>
            <span class="route-path" title="${path}">${path}</span>
          </li>
        `;
      }
    });
    el.staticList.innerHTML = staticHtml || `<li class="empty-list-msg">No matching static routes</li>`;
  }

  // List item click handlers
  const items = document.querySelectorAll('.route-ul li[data-key]');
  items.forEach(item => {
    item.addEventListener('click', () => {
      const key = item.getAttribute('data-key');
      selectEndpoint(key);
    });
  });
}

function filterCatalogue() {
  updateCatalogue();
}

function selectEndpoint(key) {
  state.selectedRouteKey = key;
  updateCatalogue();
  
  let routeData = null;
  
  if (key.startsWith('STATIC:')) {
    const path = key.replace('STATIC:', '');
    const staticData = state.staticRoutes.get(path);
    routeData = {
      method: 'GET',
      path: path,
      origin: `Static code (${staticData.sourceFile})`,
      time: 'Parsed',
      headers: [],
      queryParams: [],
      body: ''
    };
  } else {
    const dynData = state.dynamicRoutes.get(key);
    routeData = {
      method: dynData.method,
      path: dynData.path,
      origin: 'Dynamic Capture',
      time: dynData.time,
      headers: dynData.headers,
      queryParams: dynData.queryParams,
      body: dynData.body
    };
  }

  // Show right details panel
  el.detailPanelEmpty.classList.add('hidden');
  el.detailPanelContent.classList.remove('hidden');

  el.detailMethod.textContent = routeData.method;
  el.detailMethod.className = `badge badge-method ${routeData.method}`;
  el.detailPath.textContent = routeData.path;
  el.detailOrigin.textContent = routeData.origin;
  el.detailTime.textContent = routeData.time;

  // Prepopulate playground
  el.playMethod.value = routeData.method;
  
  const host = typeof chrome !== 'undefined' && chrome.devtools && chrome.devtools.inspectedWindow ? "" : "https://api.example.com";
  el.playUrl.value = routeData.origin.startsWith('Static') ? host + routeData.path : routeData.path;

  // Fill headers in playground
  el.playHeadersTable.innerHTML = '';
  if (routeData.headers && routeData.headers.length > 0) {
    routeData.headers.forEach(h => {
      const blockedHeaders = ['sec-ch-ua', 'user-agent', 'sec-fetch-site', 'referer', 'origin'];
      if (!blockedHeaders.some(term => h.name.toLowerCase().startsWith(term))) {
        addKVRow(el.playHeadersTable, h.name, h.value);
      }
    });
  }

  // Fill query params in playground
  el.playParamsTable.innerHTML = '';
  if (routeData.queryParams && routeData.queryParams.length > 0) {
    routeData.queryParams.forEach(q => addKVRow(el.playParamsTable, q.name, q.value));
  }

  el.playBody.value = routeData.body || '';

  updateSDKDisplays();
  updateMockDisplay(routeData);
}

// -------------------------------------------------------------
// GRAPH SVG MAP (VISUAL NODES VISUALIZER)
// -------------------------------------------------------------
function renderVisualGraph() {
  if (state.activeTab !== 'tab-visual-map') return;
  
  el.graphGroup.innerHTML = '';
  
  const nodes = [];
  const links = [];
  
  // Center Node
  const centerNode = { id: 'page-main', label: 'inspected-page.html', type: 'page', x: state.graphCenter.x, y: state.graphCenter.y };
  nodes.push(centerNode);
  
  const scriptMap = new Map();
  const apiNodesMap = new Map();
  
  // 1. Static connections
  state.staticRoutes.forEach((route, path) => {
    const file = route.sourceFile;
    if (!scriptMap.has(file)) {
      scriptMap.set(file, { id: `script-${file}`, label: file, type: 'script' });
    }
    
    const apiKey = `GET:${path}`;
    if (!apiNodesMap.has(apiKey)) {
      apiNodesMap.set(apiKey, { id: `api-${apiKey}`, label: `GET ${path}`, method: 'GET', path, type: 'api-get' });
    }
    
    links.push({ source: `script-${file}`, target: `api-${apiKey}` });
  });

  // 2. Dynamic connections
  state.dynamicRoutes.forEach((route, key) => {
    const [method, path] = key.split(':');
    const apiKey = key;
    if (!apiNodesMap.has(apiKey)) {
      apiNodesMap.set(apiKey, { id: `api-${apiKey}`, label: `${method} ${path}`, method, path, type: `api-${method.toLowerCase()}` });
    }
    
    links.push({ source: 'page-main', target: `api-${apiKey}` });
  });

  // Position script nodes (Ring 1)
  const scriptList = Array.from(scriptMap.values());
  const r1 = 120;
  scriptList.forEach((script, idx) => {
    const angle = (idx / scriptList.length) * 2 * Math.PI;
    script.x = state.graphCenter.x + r1 * Math.cos(angle);
    script.y = state.graphCenter.y + r1 * Math.sin(angle);
    nodes.push(script);
    links.push({ source: 'page-main', target: script.id });
  });

  // Position api nodes (Ring 2)
  const apiList = Array.from(apiNodesMap.values());
  const r2 = 250;
  apiList.forEach((api, idx) => {
    const angle = (idx / apiList.length) * 2 * Math.PI;
    api.x = state.graphCenter.x + r2 * Math.cos(angle);
    api.y = state.graphCenter.y + r2 * Math.sin(angle);
    nodes.push(api);
  });

  const nodePositionMap = new Map();
  nodes.forEach(n => nodePositionMap.set(n.id, { x: n.x, y: n.y }));

  // Render link lines
  links.forEach(l => {
    const start = nodePositionMap.get(l.source);
    const end = nodePositionMap.get(l.target);
    if (start && end) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', start.x);
      line.setAttribute('y1', start.y);
      line.setAttribute('x2', end.x);
      line.setAttribute('y2', end.y);
      line.setAttribute('class', 'link');
      line.setAttribute('marker-end', 'url(#arrow)');
      el.graphGroup.appendChild(line);
    }
  });

  // Render node circles
  nodes.forEach(n => {
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('class', `node ${n.type}`);
    group.setAttribute('transform', `translate(${n.x}, ${n.y})`);
    
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('r', n.type === 'page' ? '14' : '10');
    group.appendChild(circle);
    
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('y', '22');
    
    const displayLabel = n.label.length > 25 ? n.label.slice(0, 22) + '...' : n.label;
    text.textContent = displayLabel;
    group.appendChild(text);

    // Node click handlers
    group.addEventListener('click', () => {
      if (n.type.startsWith('api-')) {
        const matchKey = n.id.replace('api-', '');
        const targetList = state.dynamicRoutes.has(matchKey) ? matchKey : `STATIC:${n.path}`;
        selectEndpoint(targetList);
      }
    });

    el.graphGroup.appendChild(group);
  });
  
  applyZoomTransform();
}

function adjustZoom(factor) {
  state.zoom *= factor;
  applyZoomTransform();
}

function resetZoom() {
  state.zoom = 1;
  applyZoomTransform();
}

function applyZoomTransform() {
  el.graphGroup.setAttribute('transform', `scale(${state.zoom})`);
  el.graphGroup.style.transformOrigin = `${state.graphCenter.x}px ${state.graphCenter.y}px`;
}

// -------------------------------------------------------------
// PLAYGROUND REST REPLAYER (IN-PAGE CONTEXT EVALUATION)
// -------------------------------------------------------------
function triggerPlaygroundSend() {
  const method = el.playMethod.value;
  const url = el.playUrl.value;
  const body = el.playBody.value;

  const headers = {};
  el.playHeadersTable.querySelectorAll('tr').forEach(row => {
    const inputs = row.querySelectorAll('input');
    if (inputs.length >= 2 && inputs[0].value) {
      headers[inputs[0].value] = inputs[1].value;
    }
  });

  let targetUrl = url;
  const params = [];
  el.playParamsTable.querySelectorAll('tr').forEach(row => {
    const inputs = row.querySelectorAll('input');
    if (inputs.length >= 2 && inputs[0].value) {
      params.push(`${encodeURIComponent(inputs[0].value)}=${encodeURIComponent(inputs[1].value)}`);
    }
  });
  if (params.length > 0) {
    targetUrl += (targetUrl.includes('?') ? '&' : '?') + params.join('&');
  }

  el.btnPlaySend.textContent = "Sending...";
  el.btnPlaySend.disabled = true;

  const serializedOptions = JSON.stringify({
    method,
    headers,
    body: method !== 'GET' ? body : undefined
  });

  const evaluationCode = `
    fetch("${targetUrl}", ${serializedOptions})
      .then(async r => {
        const text = await r.text();
        let json = null;
        try { json = JSON.parse(text); } catch(e) {}
        
        const resHeaders = [];
        r.headers.forEach((val, key) => resHeaders.push({name: key, value: val}));

        return {
          status: r.status,
          statusText: r.statusText,
          headers: resHeaders,
          body: json || text
        };
      })
      .catch(err => {
        return { error: err.toString() };
      });
  `;

  if (typeof chrome !== 'undefined' && chrome.devtools && chrome.devtools.inspectedWindow) {
    chrome.devtools.inspectedWindow.eval(evaluationCode, { useContentScriptContext: false }, (result, isException) => {
      el.btnPlaySend.textContent = "Send";
      el.btnPlaySend.disabled = false;

      if (isException || !result) {
        renderPlaygroundResponse(500, "Execution Exception", {}, { error: "Fetch evaluation crashed or page is blocked." });
        return;
      }

      if (result.error) {
        renderPlaygroundResponse(0, "CORS / Network Error", {}, result);
      } else {
        renderPlaygroundResponse(result.status, result.statusText, result.headers, result.body);
      }
    });
  } else {
    // Fallback simulation mock outside extension
    setTimeout(() => {
      el.btnPlaySend.textContent = "Send";
      el.btnPlaySend.disabled = false;
      renderPlaygroundResponse(200, "OK (Simulation)", [{name:"content-type", value:"application/json"}], {
        simulated: true,
        message: "Network evaluations run only inside live extension DevTools contexts."
      });
    }, 800);
  }
}

function renderPlaygroundResponse(status, statusText, headers, body) {
  el.responseStatus.textContent = `${status} ${statusText}`;
  el.responseStatus.className = `badge ${status >= 200 && status < 300 ? 'badge-method GET' : 'badge-method DELETE'}`;
  
  let headerText = '';
  if (Array.isArray(headers)) {
    headerText = headers.map(h => `${h.name}: ${h.value}`).join(' | ');
  } else {
    headerText = JSON.stringify(headers);
  }
  
  el.responseMeta.textContent = headerText || 'No headers returned';
  el.responseBody.textContent = typeof body === 'object' ? JSON.stringify(body, null, 2) : body;
}

// -------------------------------------------------------------
// OPENAPI SWAGGER SPEC GENERATOR
// -------------------------------------------------------------
function updateOpenAPISpec() {
  const spec = {
    openapi: "3.0.0",
    info: {
      title: "Auto-Generated API Cartographer Specification",
      version: "1.0.0",
      description: "Discovered APIs mapped dynamically from web tracking telemetry."
    },
    paths: {}
  };

  // 1. Incorporate Static routes
  state.staticRoutes.forEach((route, path) => {
    const formattedPath = formatSwaggerPath(path);
    if (!spec.paths[formattedPath]) spec.paths[formattedPath] = {};
    spec.paths[formattedPath]['get'] = {
      summary: `Statically crawled endpoint from script files.`,
      responses: {
        "200": { description: "Successful response" }
      }
    };
  });

  // 2. Overwrite and enrich with Dynamic logged routes
  state.dynamicRoutes.forEach((route, key) => {
    const formattedPath = formatSwaggerPath(route.path);
    const method = route.method.toLowerCase();
    
    if (!spec.paths[formattedPath]) spec.paths[formattedPath] = {};
    
    const pathParams = extractPathParams(route.path);
    const parameters = [];

    // Query parameters definitions
    if (route.queryParams && route.queryParams.length > 0) {
      route.queryParams.forEach(q => {
        parameters.push({
          name: q.name,
          in: "query",
          required: false,
          schema: { type: "string" }
        });
      });
    }

    // Dynamic URL path parameters
    pathParams.forEach(param => {
      parameters.push({
        name: param,
        in: "path",
        required: true,
        schema: { type: "string" }
      });
    });

    spec.paths[formattedPath][method] = {
      summary: `Dynamically captured ${route.method} request.`,
      parameters: parameters.length > 0 ? parameters : undefined,
      responses: {
        [route.responseStatus]: {
          description: "Captured Response Schema",
          content: {
            "application/json": {
              schema: inferJsonSchema(route.responseBody)
            }
          }
        }
      }
    };
  });

  // Render to UI
  el.exportTextarea.value = JSON.stringify(spec, null, 2);
}

// Formats paths like /api/user/123 to template paths like /api/user/{param_1}
function formatSwaggerPath(path) {
  const parts = path.split('/');
  const formattedParts = parts.map((part, idx) => {
    const isId = /^[0-9]+$/.test(part) || /^[0-9a-fA-F-]{24,36}$/.test(part);
    return isId ? `{param_${idx}}` : part;
  });
  return formattedParts.join('/');
}

function extractPathParams(path) {
  const parts = path.split('/');
  const params = [];
  parts.forEach((part, idx) => {
    const isId = /^[0-9]+$/.test(part) || /^[0-9a-fA-F-]{24,36}$/.test(part);
    if (isId) {
      params.push(`param_${idx}`);
    }
  });
  return params;
}

// Auto-infers JSON Schema types based on captured payloads
function inferJsonSchema(val) {
  if (val === null || val === undefined) return { type: "string" };
  const type = typeof val;
  
  if (type === 'object') {
    if (Array.isArray(val)) {
      return {
        type: "array",
        items: val.length > 0 ? inferJsonSchema(val[0]) : { type: "string" }
      };
    } else {
      const properties = {};
      Object.keys(val).forEach(key => {
        properties[key] = inferJsonSchema(val[key]);
      });
      return {
        type: "object",
        properties
      };
    }
  } else if (type === 'number') {
    return { type: Number.isInteger(val) ? "integer" : "number" };
  } else if (type === 'boolean') {
    return { type: "boolean" };
  }
  return { type: "string" };
}

function downloadYAML() {
  const specText = el.exportTextarea.value;
  const blob = new Blob([specText], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'api_cartographer_openapi.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// -------------------------------------------------------------
// SDK CODE GENERATION & DETAILS DISPLAY
// -------------------------------------------------------------
function updateSDKDisplays() {
  if (!state.selectedRouteKey) return;
  
  const key = state.selectedRouteKey;
  let method = 'GET';
  let path = '/';
  
  if (key.startsWith('STATIC:')) {
    path = key.replace('STATIC:', '');
  } else {
    const route = state.dynamicRoutes.get(key);
    method = route.method;
    path = route.path;
  }

  const activeTab = document.querySelector('.sdk-tab-btn.active');
  const language = activeTab ? activeTab.getAttribute('data-sdk') : 'js';
  let code = '';

  switch (language) {
    case 'js':
      code = `// Fetch API client
fetch('${path}', {
  method: '${method}',
  headers: {
    'Content-Type': 'application/json'
  }${method !== 'GET' ? `,\n  body: JSON.stringify({ /* payload */ })` : ''}
})
.then(res => res.json())
.then(data => console.log(data));`;
      break;
      
    case 'ts':
      code = `// TypeScript Interface fetch client
interface APIResponse {
  [key: string]: any;
}

async function requestAPI(): Promise<APIResponse> {
  const res = await fetch('${path}', {
    method: '${method}',
    headers: { 'Content-Type': 'application/json' }
  });
  return res.json();
}`;
      break;
      
    case 'py':
      code = `# Python Requests client
import requests

url = "https://api.example.com${path}"
headers = {
    "Content-Type": "application/json"
}

response = requests.request("${method}", url, headers=headers)
print(response.json())`;
      break;
      
    case 'curl':
      code = `curl -X ${method} \\
  https://api.example.com${path} \\
  -H "Content-Type: application/json"`;
      break;
  }

  el.sdkCodeDisplay.textContent = code;
}

function updateMockDisplay(routeData) {
  const m = routeData.method.toLowerCase();
  const code = `// Express Router Handler Mock
router.${m}('${routeData.path}', (req, res) => {
  res.status(200).json({
    id: 1,
    status: "mocked",
    timestamp: new Date().toISOString()
  });
});`;
  el.mockCodeDisplay.textContent = code;
}

// -------------------------------------------------------------
// MISCELLANEOUS / HELPER FUNCTIONS
// -------------------------------------------------------------
function addKVRow(tableBody, key = '', value = '') {
  const row = document.createElement('tr');
  row.innerHTML = `
    <td><input type="text" placeholder="Key" value="${key}"></td>
    <td><input type="text" placeholder="Value" value="${value}"></td>
    <td><button class="btn danger btn-sm btn-delete-row">×</button></td>
  `;
  
  row.querySelector('.btn-delete-row').addEventListener('click', () => {
    row.remove();
  });
  
  tableBody.appendChild(row);
}

function clearLogs() {
  state.dynamicRoutes.clear();
  state.staticRoutes.clear();
  state.drifts = [];
  state.leaks = [];
  state.selectedRouteKey = null;
  
  el.detailPanelEmpty.classList.remove('hidden');
  el.detailPanelContent.classList.add('hidden');
  
  updateCatalogue();
  renderVisualGraph();
  updateOpenAPISpec();
  renderDriftAlerts();
  renderSecurityAlerts();
}

function copyToClipboard(text, successMsg) {
  navigator.clipboard.writeText(text).then(() => {
    alert(successMsg);
  });
}

// Run Initialization
init();
