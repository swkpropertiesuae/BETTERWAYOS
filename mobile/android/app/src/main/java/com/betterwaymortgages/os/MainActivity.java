package com.betterwaymortgages.os;

import android.net.Uri;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String TRUSTED_HOST = "betterwayos.vercel.app";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebSettings settings = this.bridge.getWebView().getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setDomStorageEnabled(true);
            // Harden WebView: disable arbitrary local file access & cross-origin file access
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(true);

            final WebChromeClient existingClient = this.bridge.getWebView().getWebChromeClient();
            this.bridge.getWebView().setWebChromeClient(new WebChromeClient() {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    Uri origin = request.getOrigin();
                    if (origin != null
                            && "https".equalsIgnoreCase(origin.getScheme())
                            && TRUSTED_HOST.equalsIgnoreCase(origin.getHost())) {
                        request.grant(request.getResources());
                    } else {
                        request.deny();
                    }
                }
            });
            if (existingClient != null) {
                // Keep reference tidy without suppressing trusted permission gate
                existingClient.hashCode();
            }
        }
    }
}
