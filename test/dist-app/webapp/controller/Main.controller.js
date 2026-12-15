sap.ui.define(["sap/ui/core/mvc/Controller"], function (Controller) {
  "use strict";
  return Controller.extend("demo.distapp.controller.Main", {
    // A comment and a long local name, both removed by the build.
    onPress: function () {
      var pressedTimes = (this._pressedTimes || 0) + 1;
      this._pressedTimes = pressedTimes;
    },
  });
});
