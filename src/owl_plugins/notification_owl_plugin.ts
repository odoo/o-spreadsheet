import { Plugin } from "@odoo/owl";
import { NotificationCallbacks } from "../types/notification_callbacks";

export class NotificationPlugin extends Plugin {
  static id = "NotificationPlugin";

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
