package com.caivorajewelry.gateway;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// PushNotifications.register() crashes the app when google-services.json was not in the build.
@CapacitorPlugin(name = "PushConfig")
public class PushConfigPlugin extends Plugin {
    @PluginMethod
    public void status(PluginCall call) {
        JSObject result = new JSObject();
        result.put("enabled", getContext().getResources().getBoolean(R.bool.push_enabled));
        call.resolve(result);
    }
}
