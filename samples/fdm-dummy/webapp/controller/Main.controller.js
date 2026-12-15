sap.ui.define(["sap/ui/core/mvc/Controller"], function (Controller) {
  "use strict";
  return Controller.extend("fdm.dummy.controller.Main", {
    onInit: function () {
      this._initialized = true;
      this._version = 2;
    }
  });
});
