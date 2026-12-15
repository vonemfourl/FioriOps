sap.ui.define(["sap/ui/core/mvc/Controller"], function (Controller) {
  "use strict";
  return Controller.extend("fdm.dummy.controller.Detail", {
    onInit: function () {
      this._initialized = true;
      this._detail = "v2";
    }
  });
});
