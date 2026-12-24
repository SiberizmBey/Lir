package com.anticvalley.lirremote;

import android.os.Bundle;
import android.webkit.JavascriptInterface;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Enumeration;

public class MainActivity extends BridgeActivity {

    public class LirNative {
        // Telefonun Wi-Fi IPv4 adresini döndürür. Mobil arayüz bununla
        // aynı ağdaki masaüstü bilgisayarları tarar.
        @JavascriptInterface
        public String getWifiIp() {
            try {
                Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
                String fallback = "";
                while (ifaces != null && ifaces.hasMoreElements()) {
                    NetworkInterface iface = ifaces.nextElement();
                    if (!iface.isUp() || iface.isLoopback()) continue;
                    String name = iface.getName();
                    Enumeration<InetAddress> addrs = iface.getInetAddresses();
                    while (addrs.hasMoreElements()) {
                        InetAddress addr = addrs.nextElement();
                        if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                            String ip = addr.getHostAddress();
                            if (ip != null && !ip.startsWith("169.254.")) {
                                if (name != null && name.startsWith("wlan")) return ip;
                                if (fallback.isEmpty()) fallback = ip;
                            }
                        }
                    }
                }
                return fallback;
            } catch (Exception e) {
                return "";
            }
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    public void onStart() {
        super.onStart();
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().addJavascriptInterface(new LirNative(), "LirNative");
            }
        } catch (Exception ignored) {
        }
    }
}
