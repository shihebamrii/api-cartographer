// Create the panel inside DevTools
chrome.devtools.panels.create(
  "API Cartographer",
  "icons/icon16.png",
  "panel.html",
  function(panel) {
    console.log("API Cartographer Panel registered successfully.");
  }
);
