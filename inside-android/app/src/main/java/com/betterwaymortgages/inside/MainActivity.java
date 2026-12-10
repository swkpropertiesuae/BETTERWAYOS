package com.betterwaymortgages.inside;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Standalone Betterway Inside Android application.
 * Delivers a native WhatsApp-style messaging, External Lines, Cloud PBX, and Confidential Lead Vault
 * experience with persistent sessions, WebRTC audio/video permissions, file sharing, Android notifications,
 * haptic feedback, hardware back handling, and FLAG_SECURE screenshot blocking for Vault screens.
 */
public class MainActivity extends Activity {

    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_MEDIA_PERMS = 1002;
    private static final int REQ_NOTIF_PERM = 1003;
    private static final String CHANNEL_ID = "betterway_inside_messages";
    private static final int APP_BUILD_NUMBER = 1;

    private static final Set<String> TRUSTED_HOSTS = new HashSet<>(Arrays.asList(
            "os.betterwaymortgages.ae",
            "inside.betterwaymortgages.ae"
    ));

    private FrameLayout rootContainer;
    private WebView webView;
    private LinearLayout splashOverlay;
    private LinearLayout offlineOverlay;
    private TextView offlineDetailText;

    private ValueCallback<Uri[]> filePathCallback;
    private PermissionRequest pendingWebPermissionRequest;
    private volatile boolean vaultSecureActive = true;
    private volatile boolean currentPageTrusted = false;
    private boolean mainFrameError = false;
    private boolean firstPaintDone = false;
    private String startUrl;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Fail-closed screenshot/screen-recording protection from first frame until trusted app page toggles it.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);

        startUrl = getString(R.string.inside_start_url);
        configureSystemBars();
        createNotificationChannel();
        requestNotificationPermissionIfNeeded();

        rootContainer = new FrameLayout(this);
        rootContainer.setBackgroundColor(Color.parseColor("#070E1A"));
        applyEdgeToEdgeInsets(rootContainer);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#070E1A"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        configureWebView(webView);

        rootContainer.addView(
                webView,
                new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        );

        splashOverlay = buildSplashOverlay();
        rootContainer.addView(
                splashOverlay,
                new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        );

        offlineOverlay = buildOfflineOverlay();
        offlineOverlay.setVisibility(View.GONE);
        rootContainer.addView(
                offlineOverlay,
                new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        );

        setContentView(rootContainer);
        registerModernBackHandler();

        String initialUrl = resolveIntentUrl(getIntent(), true);
        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(initialUrl != null ? initialUrl : startUrl);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        // Only navigate when launched from an explicit trusted deep link; reopening from a notification preserves active state.
        String target = resolveIntentUrl(intent, false);
        if (target != null && !target.isEmpty() && webView != null && !target.equals(webView.getUrl())) {
            webView.loadUrl(target);
        }
    }

    private boolean isTrustedAppUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isEmpty()) return false;
        try {
            Uri uri = Uri.parse(rawUrl);
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.US) : "";
            String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.US) : "";
            return "https".equals(scheme) && TRUSTED_HOSTS.contains(host);
        } catch (Exception ignored) {
            return false;
        }
    }

    private String resolveIntentUrl(Intent intent, boolean fallbackToStartUrl) {
        if (intent != null && Intent.ACTION_VIEW.equals(intent.getAction()) && intent.getData() != null) {
            Uri uri = intent.getData();
            if (isTrustedAppUrl(uri.toString())) {
                return uri.toString();
            }
        }
        return fallbackToStartUrl ? startUrl : null;
    }

    private void configureSystemBars() {
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        int navy = Color.parseColor("#070E1A");
        w.setStatusBarColor(navy);
        w.setNavigationBarColor(navy);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController ctrl = w.getInsetsController();
            if (ctrl != null) {
                ctrl.setSystemBarsAppearance(0, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS);
                ctrl.setSystemBarsAppearance(0, WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
            }
        }
    }

    private void applyEdgeToEdgeInsets(final View target) {
        target.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    Insets sys = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                    v.setPadding(sys.left, sys.top, sys.right, sys.bottom);
                    return WindowInsets.CONSUMED;
                } else {
                    @SuppressWarnings("deprecation")
                    int left = insets.getSystemWindowInsetLeft();
                    @SuppressWarnings("deprecation")
                    int top = insets.getSystemWindowInsetTop();
                    @SuppressWarnings("deprecation")
                    int right = insets.getSystemWindowInsetRight();
                    @SuppressWarnings("deprecation")
                    int bottom = insets.getSystemWindowInsetBottom();
                    v.setPadding(left, top, right, bottom);
                    return insets;
                }
            }
        });
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void configureWebView(WebView wv) {
        WebSettings s = wv.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        String defaultUa = s.getUserAgentString();
        s.setUserAgentString(defaultUa + " BetterwayInsideAndroid/" + getString(R.string.inside_version_name));

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(wv, false);

        wv.addJavascriptInterface(new InsideNativeBridge(), "BetterwayInsideNative");

        wv.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                mainFrameError = false;
                currentPageTrusted = isTrustedAppUrl(url);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.US) : "";
                String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.US) : "";

                // Defense-in-depth: block tel:/wa.me handoffs while Vault secure mode is active
                if (vaultSecureActive && ("tel".equals(scheme) || "sms".equals(scheme) || host.contains("wa.me") || host.contains("whatsapp.com"))) {
                    return true;
                }

                if ("https".equals(scheme) && TRUSTED_HOSTS.contains(host)) {
                    return false;
                }

                if ("https".equals(scheme) || "mailto".equals(scheme) || "tel".equals(scheme) || "geo".equals(scheme)) {
                    try {
                        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                        startActivity(intent);
                    } catch (Exception ignored) {
                        // Ignore unresolvable external intents
                    }
                    return true;
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                mainFrameError = false;
                currentPageTrusted = isTrustedAppUrl(url);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                CookieManager.getInstance().flush();
                currentPageTrusted = isTrustedAppUrl(url);
                if (!mainFrameError) {
                    offlineOverlay.setVisibility(View.GONE);
                }
                if (!firstPaintDone) {
                    firstPaintDone = true;
                    splashOverlay.animate().alpha(0f).setDuration(220).withEndAction(new Runnable() {
                        @Override
                        public void run() {
                            splashOverlay.setVisibility(View.GONE);
                        }
                    }).start();
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame()) {
                    mainFrameError = true;
                    splashOverlay.setVisibility(View.GONE);
                    offlineDetailText.setText("Check your Wi-Fi or mobile network and tap Reconnect.");
                    offlineOverlay.setVisibility(View.VISIBLE);
                }
            }
        });

        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
                if (MainActivity.this.filePathCallback != null) {
                    MainActivity.this.filePathCallback.onReceiveValue(null);
                }
                MainActivity.this.filePathCallback = filePathCallback;

                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);

                String[] acceptTypes = fileChooserParams != null ? fileChooserParams.getAcceptTypes() : null;
                if (acceptTypes != null) {
                    List<String> mimes = new ArrayList<>();
                    for (String t : acceptTypes) {
                        // Only real MIME types are valid; extensions like ".pdf" would match nothing.
                        if (t != null && t.trim().contains("/")) mimes.add(t.trim());
                    }
                    if (mimes.size() == 1) {
                        intent.setType(mimes.get(0));
                    } else if (mimes.size() > 1) {
                        intent.putExtra(Intent.EXTRA_MIME_TYPES, mimes.toArray(new String[0]));
                    }
                }

                try {
                    startActivityForResult(Intent.createChooser(intent, "Attach to Betterway Inside"), REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception ex) {
                    MainActivity.this.filePathCallback = null;
                    return false;
                }
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                Uri origin = request.getOrigin();
                String scheme = origin != null && origin.getScheme() != null ? origin.getScheme().toLowerCase(Locale.US) : "";
                String host = origin != null && origin.getHost() != null ? origin.getHost().toLowerCase(Locale.US) : "";
                if (!"https".equals(scheme) || !TRUSTED_HOSTS.contains(host)) {
                    request.deny();
                    return;
                }
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        handleWebPermissionRequest(request);
                    }
                });
            }
        });

        wv.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                try {
                    Uri uri = Uri.parse(url);
                    if (!isTrustedAppUrl(url)) {
                        return; // never attach session cookies or download from untrusted origins
                    }
                    String rawName = URLUtil.guessFileName(url, contentDisposition, mimetype);
                    String filename = rawName.replaceAll("[/\\\\:*?\"<>|\\r\\n]+", "_").replaceAll("^\\.+", "");
                    if (filename.isEmpty()) filename = "betterway-download";

                    DownloadManager.Request req = new DownloadManager.Request(uri);
                    req.setMimeType(mimetype);
                    String cookies = CookieManager.getInstance().getCookie(url);
                    if (cookies != null && !cookies.isEmpty()) {
                        req.addRequestHeader("Cookie", cookies);
                    }
                    req.addRequestHeader("User-Agent", userAgent);
                    req.setTitle(filename);
                    req.setDescription("Downloading from Betterway Inside");
                    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
                    } else {
                        // API 26-28: avoid SecurityException without WRITE_EXTERNAL_STORAGE permission.
                        req.setDestinationInExternalFilesDir(MainActivity.this, Environment.DIRECTORY_DOWNLOADS, filename);
                    }
                    DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                    if (dm != null) {
                        dm.enqueue(req);
                    }
                } catch (Exception ignored) {
                    // Ignore malformed download URLs
                }
            }
        });
    }

    private void handleWebPermissionRequest(PermissionRequest request) {
        List<String> requestedSafe = new ArrayList<>();
        List<String> needed = new ArrayList<>();
        for (String res : request.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                requestedSafe.add(res);
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    needed.add(Manifest.permission.RECORD_AUDIO);
                }
            } else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                requestedSafe.add(res);
                if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                    needed.add(Manifest.permission.CAMERA);
                }
            }
        }
        if (requestedSafe.isEmpty()) {
            request.deny();
            return;
        }
        if (needed.isEmpty()) {
            request.grant(requestedSafe.toArray(new String[0]));
            return;
        }
        if (pendingWebPermissionRequest != null) {
            try {
                pendingWebPermissionRequest.deny();
            } catch (Exception ignored) {
            }
        }
        pendingWebPermissionRequest = request;
        requestPermissions(needed.toArray(new String[0]), REQ_MEDIA_PERMS);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_MEDIA_PERMS && pendingWebPermissionRequest != null) {
            PermissionRequest req = pendingWebPermissionRequest;
            pendingWebPermissionRequest = null;
            List<String> allowed = new ArrayList<>();
            for (String res : req.getResources()) {
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                        && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    allowed.add(res);
                } else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)
                        && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    allowed.add(res);
                }
            }
            if (!allowed.isEmpty()) {
                req.grant(allowed.toArray(new String[0]));
            } else {
                req.deny();
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER && filePathCallback != null) {
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    results = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) {
                        results[i] = clip.getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    private void registerModernBackHandler() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    new OnBackInvokedCallback() {
                        @Override
                        public void onBackInvoked() {
                            handleInsideBackNavigation();
                        }
                    }
            );
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleInsideBackNavigation();
    }

    private void handleInsideBackNavigation() {
        if (webView == null) {
            moveTaskToBack(true);
            return;
        }
        webView.evaluateJavascript(
                "(function(){ return Boolean(window.__bwInsideHandleBack && window.__bwInsideHandleBack()); })()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if ("true".equals(value)) {
                            return;
                        }
                        if (webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            moveTaskToBack(true);
                        }
                    }
                }
        );
    }

    private LinearLayout buildSplashOverlay() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setBackgroundColor(Color.parseColor("#070E1A"));
        int pad = dp(32);
        layout.setPadding(pad, pad, pad, pad);

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.betterway_splash_logo);
        logo.setAdjustViewBounds(true);
        LinearLayout.LayoutParams lpLogo = new LinearLayout.LayoutParams(dp(220), ViewGroup.LayoutParams.WRAP_CONTENT);
        lpLogo.bottomMargin = dp(18);
        layout.addView(logo, lpLogo);

        TextView pill = new TextView(this);
        pill.setText("BETTERWAY INSIDE");
        pill.setTextColor(Color.parseColor("#D7B158"));
        pill.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        pill.setTypeface(Typeface.DEFAULT_BOLD);
        pill.setLetterSpacing(0.18f);
        GradientDrawable pillBg = new GradientDrawable();
        pillBg.setColor(Color.parseColor("#111C2E"));
        pillBg.setCornerRadius(dp(999));
        pillBg.setStroke(dp(1), Color.parseColor("#D7B158"));
        pill.setBackground(pillBg);
        pill.setPadding(dp(16), dp(6), dp(16), dp(6));
        LinearLayout.LayoutParams lpPill = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lpPill.bottomMargin = dp(10);
        layout.addView(pill, lpPill);

        TextView sub = new TextView(this);
        sub.setText("Connecting Staff Chats, Lead Vault & Cloud PBX…");
        sub.setTextColor(Color.parseColor("#94A3B8"));
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        sub.setGravity(Gravity.CENTER);
        layout.addView(sub);

        return layout;
    }

    private LinearLayout buildOfflineOverlay() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setBackgroundColor(Color.parseColor("#070E1A"));
        int pad = dp(32);
        layout.setPadding(pad, pad, pad, pad);

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.betterway_splash_logo);
        logo.setAdjustViewBounds(true);
        LinearLayout.LayoutParams lpLogo = new LinearLayout.LayoutParams(dp(190), ViewGroup.LayoutParams.WRAP_CONTENT);
        lpLogo.bottomMargin = dp(20);
        layout.addView(logo, lpLogo);

        TextView title = new TextView(this);
        title.setText("Connection Interrupted");
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams lpTitle = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lpTitle.bottomMargin = dp(8);
        layout.addView(title, lpTitle);

        offlineDetailText = new TextView(this);
        offlineDetailText.setText("Check your Wi-Fi or mobile network and tap Reconnect.");
        offlineDetailText.setTextColor(Color.parseColor("#94A3B8"));
        offlineDetailText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        offlineDetailText.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams lpDetail = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lpDetail.bottomMargin = dp(22);
        layout.addView(offlineDetailText, lpDetail);

        Button retryBtn = new Button(this);
        retryBtn.setText("Reconnect Now");
        retryBtn.setAllCaps(false);
        retryBtn.setTextColor(Color.WHITE);
        retryBtn.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable btnBg = new GradientDrawable();
        btnBg.setColor(Color.parseColor("#0E6954"));
        btnBg.setCornerRadius(dp(14));
        retryBtn.setBackground(btnBg);
        retryBtn.setPadding(dp(26), dp(12), dp(26), dp(12));
        retryBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                offlineOverlay.setVisibility(View.GONE);
                if (webView.getUrl() != null && !webView.getUrl().isEmpty() && !webView.getUrl().startsWith("about:")) {
                    webView.reload();
                } else {
                    webView.loadUrl(startUrl);
                }
            }
        });
        layout.addView(retryBtn);

        return layout;
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    getString(R.string.channel_messages_name),
                    NotificationManager.IMPORTANCE_HIGH
            );
            ch.setDescription(getString(R.string.channel_messages_desc));
            ch.enableVibration(true);
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.createNotificationChannel(ch);
            }
        }
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF_PERM);
            }
        }
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value,
                getResources().getDisplayMetrics()
        ));
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.stopLoading();
            android.view.ViewParent parent = webView.getParent();
            if (parent instanceof android.view.ViewGroup) {
                ((android.view.ViewGroup) parent).removeView(webView);
            }
            webView.destroy();
            webView = null;
        }
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(null);
            filePathCallback = null;
        }
        super.onDestroy();
    }

    /**
     * Native bridge exposed to Betterway Inside JS (`window.BetterwayInsideNative`).
     */
    private class InsideNativeBridge {

        @JavascriptInterface
        public boolean isNativeAndroid() {
            return currentPageTrusted;
        }

        @JavascriptInterface
        public String getAppVersion() {
            return currentPageTrusted ? getString(R.string.inside_version_name) : "";
        }

        @JavascriptInterface
        public int getBuildNumber() {
            if (!currentPageTrusted) return 0;
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    return (int) getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode();
                }
                @SuppressWarnings("deprecation")
                int legacyCode = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
                return legacyCode;
            } catch (Exception e) {
                return APP_BUILD_NUMBER;
            }
        }

        @JavascriptInterface
        public void setScreenSecure(final boolean blocked) {
            if (!currentPageTrusted) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (webView == null || !isTrustedAppUrl(webView.getUrl())) {
                        return;
                    }
                    vaultSecureActive = blocked;
                    if (blocked) {
                        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                    } else {
                        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                    }
                }
            });
        }

        @JavascriptInterface
        public void haptic(final String style) {
            if (!currentPageTrusted) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (webView == null || !isTrustedAppUrl(webView.getUrl())) {
                        return;
                    }
                    try {
                        long ms = "heavy".equals(style) ? 35 : "medium".equals(style) ? 20 : 12;
                        Vibrator vibrator = null;
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                            VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                            if (vm != null) vibrator = vm.getDefaultVibrator();
                        } else {
                            @SuppressWarnings("deprecation")
                            Vibrator legacy = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                            vibrator = legacy;
                        }
                        if (vibrator != null && vibrator.hasVibrator()) {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                                vibrator.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
                            } else {
                                @SuppressWarnings("deprecation")
                                long legacyMs = ms;
                                vibrator.vibrate(legacyMs);
                            }
                        }
                    } catch (Exception ignored) {
                        // Ignore devices without haptics
                    }
                }
            });
        }

        @JavascriptInterface
        public void showNotification(final String title, final String body, final String tag) {
            if (!currentPageTrusted) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (webView == null || !isTrustedAppUrl(webView.getUrl())) {
                        return;
                    }
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                            return;
                        }
                        Intent openIntent = new Intent(MainActivity.this, MainActivity.class);
                        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
                        PendingIntent pi = PendingIntent.getActivity(MainActivity.this, 0, openIntent, piFlags);

                        String safeTitle = title != null && !title.isEmpty()
                                ? title.substring(0, Math.min(title.length(), 140))
                                : "Betterway Inside";
                        String safeBody = body != null
                                ? body.substring(0, Math.min(body.length(), 400))
                                : "";

                        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                                ? new Notification.Builder(MainActivity.this, CHANNEL_ID)
                                : new Notification.Builder(MainActivity.this);

                        builder.setSmallIcon(R.drawable.ic_notification)
                                .setColor(Color.parseColor("#0E6954"))
                                .setContentTitle(safeTitle)
                                .setContentText(safeBody)
                                .setAutoCancel(true)
                                .setContentIntent(pi);

                        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                        if (nm != null) {
                            int id = (tag != null ? tag.hashCode() : 101) & 0x7fffffff;
                            nm.notify(id, builder.build());
                        }
                    } catch (Exception ignored) {
                        // Ignore notification permission errors
                    }
                }
            });
        }
    }
}
