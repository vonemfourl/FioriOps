sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
  ],
  function (Controller, JSONModel, MessageToast) {
    "use strict";

    return Controller.extend("demo.purchaseorder.controller.Main", {
      onInit: function () {
        var orders = [
          { id: "A-1001", supplier: "Paper and More", amount: "120.50" },
          { id: "A-1002", supplier: "Blue Office", amount: "89.00" },
          { id: "A-1003", supplier: "Green Desk", amount: "410.25" },
        ];
        this.getView().setModel(new JSONModel({ orders: orders }));
      },

      onCount: function () {
        var count = this.getView().getModel().getProperty("/orders").length;
        MessageToast.show(count + " purchase orders");
      },

      onRefresh: function () {
        this.getView().getModel().refresh(true);
        MessageToast.show("List refreshed");
      },
    });
  },
);
