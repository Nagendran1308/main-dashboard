/**
 * Crisis Management Dashboard — app.js
 * Integrations:
 *   - Gen AI: Anthropic Claude API (via AWS Bedrock in production)
 *   - AWS Services: IoT Core, S3, Lambda, SageMaker, Bedrock, QuickSight (mocked)
 */

var app = angular.module("crisisApp", []);

// ── Sanitize HTML for ng-bind-html ────────────────────────────────────────
app.filter('trust', ['$sce', function($sce) {
    return function(val) { return $sce.trustAsHtml(val); };
}]);

// ── Main Controller ───────────────────────────────────────────────────────
app.controller("MainController", function ($scope, $http, $sce, $timeout) {

    // ── Load location data ──────────────────────────────────────────────
    $http.get('location.json').then(function(response) {
        $scope.statesData = response.data.states;
        $scope.states = $scope.statesData.map(s => s.name);
        updateDistricts();
    });

    $scope.lastUpdated = "06-03-2026 12:00 am";

    // ── Summary card data ───────────────────────────────────────────────
    $scope.risk       = { high: 943, medium: 597, low: 28588 };
    $scope.mitigation = { no: 29352, yes: 406 };
    $scope.waterLevel = { danger: 1, warning: 2, alert: 5 };

    $scope.timeRows = [
        { time: "9:00 pm",  normal: 18902, low: 420, medium: 210, high: 55 },
        { time: "10:00 pm", normal: 19087, low: 390, medium: 180, high: 40 },
        { time: "11:00 pm", normal: 19139, low: 410, medium: 195, high: 48 },
        { time: "12:00 am", normal: 19383, low: 380, medium: 160, high: 22 }
    ];

    $scope.donut = { total: 1540, pe: 1516, pmu: 9, ppuSSU: 15 };

    // ── Dashboard context for AI ────────────────────────────────────────
    var DASHBOARD_CONTEXT = `
You are an AI assistant embedded in a Crisis Management Dashboard for monitoring power substations and flood risk.

Current Dashboard Data:
- Substation Risk: High=943, Medium=597, Low=28,588
- Mitigation Status: Not mitigated=29,352, Mitigated=406
- Water Level Stations: Danger=1, Warning=2, Alert=5, Normal=384
- Recent trend: Water levels rising at 9pm-12am window
- Substation types at risk: PE=1516, PMU=9, PPU/SSU=15 (Total=1540 at risk)
- AWS Infrastructure: IoT Core (392 sensors), SageMaker risk model, S3 data lake, Lambda processors

Respond concisely and professionally. Use bullet points when listing actions. 
If generating reports, use a structured format. Always provide actionable recommendations.
Keep responses under 250 words unless generating a full report.
    `.trim();

    // ════════════════════════════════════════════════════════════════════
    //  GEN AI PANEL
    // ════════════════════════════════════════════════════════════════════

    $scope.showAIPanel  = false;
    $scope.aiTyping     = false;
    $scope.aiUserInput  = "";
    $scope.chatMessages = [];

    // Toggle AI panel
    $scope.toggleAIPanel = function() {
        $scope.showAIPanel = !$scope.showAIPanel;
        if ($scope.showAIPanel) {
            $timeout(function() { scrollChatToBottom(); }, 100);
        }
    };

    // Clear chat history
    $scope.clearChat = function() {
        $scope.chatMessages = [];
    };

    // Quick insight from filter bar button
    $scope.getQuickInsight = function() {
        $scope.showAIPanel = true;
        var stateStr = $scope.selectedStates && $scope.selectedStates.length > 0
            ? $scope.selectedStates.join(", ")
            : "All States";
        var distStr  = $scope.selectedDistrict || "All Districts";
        var prompt   = "Provide a quick risk insight for " + stateStr + " / " + distStr +
                       " based on the current dashboard data.";
        $timeout(function() { sendMessage(prompt); }, 200);
    };

    // Send a quick chip prompt
    $scope.sendQuickPrompt = function(promptText) {
        sendMessage(promptText);
    };

    // Handle Enter key in textarea (Shift+Enter = new line)
    $scope.onAIKeydown = function($event) {
        if ($event.keyCode === 13 && !$event.shiftKey) {
            $event.preventDefault();
            $scope.sendAIMessage();
        }
    };

    // Send user message from input box
    $scope.sendAIMessage = function() {
        var text = ($scope.aiUserInput || "").trim();
        if (!text) return;
        $scope.aiUserInput = "";
        sendMessage(text);
    };

    // Core send function
    function sendMessage(userText) {
        // Add user message
        $scope.chatMessages.push({
            role:           "user",
            content:        userText,
            displayContent: $sce.trustAsHtml(escapeHtml(userText))
        });

        $scope.aiTyping = true;
        scrollChatToBottom();

        // Build messages array for API (exclude displayContent)
        var apiMessages = $scope.chatMessages
            .filter(function(m) { return m.role === "user" || m.role === "assistant"; })
            .map(function(m)    { return { role: m.role, content: m.content }; });

        // Call via local Python proxy (avoids browser CORS block).
        // Proxy forwards to api.anthropic.com with your API key server-side.
        // Start proxy first:  python proxy_server.py
        fetch("http://localhost:3000/api/chat", {
            method:  "POST",
            headers: { "Content-Type": "application/json" },
            body:    JSON.stringify({
                model:      "claude-sonnet-4-20250514",
                max_tokens: 1000,
                system:     DASHBOARD_CONTEXT,
                messages:   apiMessages
            })
        })
        .then(function(res) { return res.json(); })
        .then(function(data) {
            $scope.$apply(function() {
                $scope.aiTyping = false;
                var raw = "";
                if (data.content && data.content.length > 0) {
                    raw = data.content[0].text || "";
                } else if (data.error) {
                    raw = "⚠️ API error: " + data.error.message;
                }
                $scope.chatMessages.push({
                    role:           "assistant",
                    content:        raw,
                    displayContent: $sce.trustAsHtml(simpleMarkdown(raw))
                });
                $timeout(scrollChatToBottom, 80);
            });
        })
        .catch(function(err) {
            $scope.$apply(function() {
                $scope.aiTyping = false;
                $scope.chatMessages.push({
                    role:           "assistant",
                    content:        "Network error. Please check your connection.",
                    displayContent: $sce.trustAsHtml('<span style="color:#e53935;">⚠️ Network error. Please check your connection or API key.</span>')
                });
                $timeout(scrollChatToBottom, 80);
            });
        });
    }

    // ── Simple markdown → HTML (bold, bullets, line breaks) ────────────
    function simpleMarkdown(text) {
        if (!text) return "";
        var html = escapeHtml(text);
        // Bold: **text**
        html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
        // Bullet lines starting with * or -
        html = html.replace(/^[\*\-] (.+)/gm, "<li>$1</li>");
        html = html.replace(/(<li>.*<\/li>)/gs, "<ul>$1</ul>");
        // Numbered list
        html = html.replace(/^\d+\. (.+)/gm, "<li>$1</li>");
        // Line breaks
        html = html.replace(/\n/g, "<br>");
        return html;
    }

    function escapeHtml(text) {
        return text
            .replace(/&/g,  "&amp;")
            .replace(/</g,  "&lt;")
            .replace(/>/g,  "&gt;")
            .replace(/"/g,  "&quot;");
    }

    function scrollChatToBottom() {
        var el = document.getElementById("aiChatMessages");
        if (el) el.scrollTop = el.scrollHeight;
    }

    // ════════════════════════════════════════════════════════════════════
    //  AWS SERVICE MOCK INTEGRATIONS
    //  In production, replace these with actual AWS SDK calls or
    //  API Gateway endpoints backed by Lambda.
    // ════════════════════════════════════════════════════════════════════

    /**
     * AWS IoT Core – Simulates receiving real-time sensor data.
     * Production: Subscribe to AWS IoT MQTT topic via AWS IoT Device SDK.
     *   import { mqtt, iot } from 'aws-iot-device-sdk-v2';
     *   connection.subscribe("crisisapp/sensors/#", mqtt.QoS.AtLeastOnce, onMessage);
     */
    $scope.awsIoTStatus = { connected: true, devices: 392, lastEvent: "Sensor #A217 – Level rising" };

    /**
     * Amazon S3 – Upload data button triggers S3 PUT.
     * Production: Use presigned URL from Lambda or direct AWS SDK call.
     *   const s3 = new AWS.S3({ region: 'ap-southeast-1' });
     *   s3.upload({ Bucket: 'crisis-data-lake', Key: filename, Body: file }).promise();
     */
    $scope.uploadData = function () {
        // TODO: Replace alert with actual S3 upload logic
        alert("Upload to AWS S3 bucket: s3://crisis-data-lake/uploads/\n\nIn production, use a presigned URL from API Gateway + Lambda.");
    };

    /**
     * AWS SageMaker – AI risk prediction badges on summary cards.
     * Production: Call SageMaker endpoint via API Gateway.
     *   POST https://<api-gw>.execute-api.ap-southeast-1.amazonaws.com/prod/predict
     *   { "substations": [...], "water_levels": [...] }
     */
    $scope.aiPredictions = {
        riskTrend:    "Risk ↑ 12% in 6h",
        actionsDue:   "127 actions due",
        floodRisk:    "Flood risk HIGH"
    };

    /**
     * Amazon QuickSight – Opens QuickSight embedded dashboard.
     * Production: Embed via QuickSight GenerateEmbedUrlForRegisteredUser API.
     */
    $scope.openQuickSight = function() {
        alert("Opening Amazon QuickSight Dashboard.\n\nIn production, embed via QuickSight API or open in new tab:\nhttps://<region>.quicksight.aws.amazon.com/sn/dashboards/<dashboard-id>");
    };

    // ════════════════════════════════════════════════════════════════════
    //  ARCGIS MAP
    // ════════════════════════════════════════════════════════════════════
    require([
        "esri/Map", "esri/views/MapView", "esri/layers/FeatureLayer",
        "esri/widgets/Search", "esri/widgets/Home", "esri/widgets/Zoom",
        "esri/widgets/LayerList", "esri/widgets/Legend", "esri/widgets/Expand",
        "esri/widgets/Measurement", "esri/widgets/Locate", "esri/widgets/BasemapGallery"
    ], function(Map, MapView, FeatureLayer, Search, Home, Zoom, LayerList, Legend, Expand,
                Measurement, Locate, BasemapGallery) {

        var map  = new Map({ basemap: "streets-navigation-vector" });
        var view = new MapView({ container: "map", map: map, center: [101.9758, 4.2105], zoom: 6 });

        var featureLayer = new FeatureLayer({
            url: "https://services.arcgis.com/V6ZHFr6zdgNZuVG0/ArcGIS/rest/services/Earthquakes_from_last_week/FeatureServer/0"
        });
        map.add(featureLayer);

        var searchWidget = new Search({
            view: view,
            sources: [
                { layer: featureLayer, searchFields: ["place"], displayField: "place", exactMatch: false,
                  outFields: ["*"], name: "Earthquakes Layer", placeholder: "Search earthquakes" },
                { url: "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer",
                  name: "World Geocoding Service", placeholder: "Find address or place" }
            ]
        });
        view.ui.add(searchWidget,          "top-right");
        view.ui.add(new Home({ view }),     "top-left");
        view.ui.add(new Locate({ view }),   "top-left");

        var basemapGallery = new BasemapGallery({ view });
        var legend         = new Legend({ view });
        var layerList      = new LayerList({ view });
        var measurement    = new Measurement({ view });

        view.ui.add(new Expand({ view, content: basemapGallery }), "top-right");
        view.ui.add(new Expand({ view, content: legend }),         "top-right");
        view.ui.add(new Expand({ view, content: layerList }),      "top-right");
        view.ui.add(new Expand({ view, content: measurement }),    "top-right");
    });

    // ════════════════════════════════════════════════════════════════════
    //  FILTER BAR LOGIC (unchanged from original)
    // ════════════════════════════════════════════════════════════════════

    $scope.selectedStateLabel    = "All States";
    $scope.selectedDistrictLabel = "All Districts";

    $scope.submit = function () {
        alert("Filter applied: " + ($scope.selectedStates.length ? $scope.selectedStates.join(", ") : "All States") + " / " + $scope.selectedDistrict);
    };

    $scope.clear = function () {
        $scope.selectedState         = [];
        $scope.selectedStates        = [];
        $scope.selectedStateLabel    = "All States";
        $scope.selectedDistrict      = "All Districts";
        $scope.selectedDistrictLabel = "All Districts";
        updateDistricts();
    };

    $scope.onStateChange = function() {
        $scope.selectedStateLabel = $scope.selectedState || "All States";
        if ($scope.selectedState === "All States") {
            $scope.selectedDistrict = "All Districts"; $scope.selectedDistrictLabel = "All Districts";
            updateDistricts();
        } else {
            var found = $scope.statesData.find(function(s) { return s.name === $scope.selectedState; });
            $scope.districts = found ? found.districts : [];
            $scope.selectedDistrict = "All Districts"; $scope.selectedDistrictLabel = "All Districts";
        }
    };

    $scope.onDistrictChange = function() {
        $scope.selectedDistrictLabel = $scope.selectedDistrict || "All Districts";
    };

    $scope.clearState = function($event) {
        $event.stopPropagation();
        $scope.selectedStates = []; $scope.selectedStateLabel = "All States";
        $scope.selectedDistrict = "All Districts"; $scope.selectedDistrictLabel = "All Districts";
        updateDistricts();
    };

    $scope.clearDistrict = function($event) {
        $event.stopPropagation();
        $scope.selectedDistrict = "All Districts"; $scope.selectedDistrictLabel = "All Districts";
    };

    $scope.dropdowns   = { state: false, district: false };
    $scope.selectedStates = [];

    $scope.toggleDropdown = function(type, $event) {
        $event.stopPropagation();
        angular.forEach($scope.dropdowns, function(val, key) { if (key !== type) $scope.dropdowns[key] = false; });
        $scope.dropdowns[type] = !$scope.dropdowns[type];
    };

    angular.element(document).on('click', function() {
        $scope.$apply(function() { $scope.dropdowns.state = false; $scope.dropdowns.district = false; });
    });

    $scope.toggleState = function(s, $event) {
        $event.stopPropagation();
        var idx = $scope.selectedStates.indexOf(s.name);
        if (idx === -1) { $scope.selectedStates.push(s.name); } else { $scope.selectedStates.splice(idx, 1); }
        updateDistricts(); updateStateLabel();
    };

    $scope.isStateSelected   = function(name) { return $scope.selectedStates.indexOf(name) !== -1; };

    $scope.selectAllStates = function() {
        if ($scope.isAllStatesSelected()) { $scope.selectedStates = []; }
        else { $scope.selectedStates = $scope.statesData.map(function(s) { return s.name; }); }
        updateDistricts(); updateStateLabel();
    };

    $scope.isAllStatesSelected = function() {
        if ($scope.statesData != undefined) return $scope.selectedStates.length === $scope.statesData.length;
    };

    function updateStateLabel() {
        var count = $scope.selectedStates.length;
        $scope.selectedStateLabel = count === 0 ? "All States" : $scope.selectedStates.join(", ");
    }

    function updateDistricts() {
        var raw = [];
        if (!$scope.statesData) return;
        if ($scope.selectedStates.length === 0) {
            raw = $scope.statesData.reduce(function(acc, state) { return acc.concat(state.districts || []); }, []);
        } else {
            $scope.statesData.filter(function(s) { return $scope.selectedStates.indexOf(s.name) !== -1; })
                .forEach(function(s) { raw = raw.concat(s.districts || []); });
        }
        var seen = {};
        $scope.districts = raw.filter(function(d) { if (!d || seen[d]) return false; seen[d] = true; return true; });
        $scope.selectedDistrict = "All Districts"; $scope.selectedDistrictLabel = "All Districts";
    }

    $scope.removeState = function(stateName, $event) {
        $event.stopPropagation();
        var idx = $scope.selectedStates.indexOf(stateName);
        if (idx !== -1) $scope.selectedStates.splice(idx, 1);
        updateStateLabel(); updateDistricts();
    };

});
