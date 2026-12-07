import { Plugin } from "@odoo/owl";
import { NotificationCallbacks } from "../types/notification_callbacks";

export class NotificationPlugin extends Plugin {
  static id = "NotificationPlugin";
  static sequence = 0; //FIXME Owl 3, could be removed after https://github.com/odoo/owl/pull/2085

  notifyUser: NotificationCallbacks["notifyUser"] = (notification) =>
    window.alert(notification.text);
  askConfirmation: NotificationCallbacks["askConfirmation"] = (content, confirm, cancel) => {
    if (window.confirm(content)) {
      confirm();
    } else {
      cancel?.();
    }
  };
  raiseError: NotificationCallbacks["raiseError"] = (text, callback) => {
    window.alert(text);
    callback?.();
  };
}
