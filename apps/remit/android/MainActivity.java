package org.bitagent.bitremit;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.io.*;
import java.nio.charset.StandardCharsets;

/** Only bundled content. No native bridge, external navigation or intent input. */
public final class MainActivity extends Activity {
    private WebView guide;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(0xfff5f5ed);
        frame.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                         insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        setContentView(frame);
        try (InputStream input = getAssets().open("BitRemit.html")) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] block = new byte[8192];
            int n;
            while ((n = input.read(block)) != -1) bytes.write(block,0,n);
            guide = new WebView(this);
            WebSettings settings = guide.getSettings();
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setBlockNetworkLoads(true);
            settings.setDomStorageEnabled(false);
            settings.setJavaScriptCanOpenWindowsAutomatically(false);
            settings.setJavaScriptEnabled(true);
            guide.setSaveEnabled(false);
            guide.setImportantForAutofill(WebView.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
            guide.setWebViewClient(new WebViewClient() {
                @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                    return true;
                }
                @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) {
                    return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
                }
            });
            frame.addView(guide);
            guide.loadDataWithBaseURL("https://bitremit.invalid/",new String(bytes.toByteArray(),
                StandardCharsets.UTF_8),"text/html","UTF-8",null);
        } catch (IOException | RuntimeException unavailable) {
            TextView help = new TextView(this);
            help.setText("Open the offline HTML guide in a browser.\nافتح الدليل في المتصفح.");
            frame.addView(help);
        }
    }
    @Override protected void onDestroy() {
        if (guide != null) {
            if (guide.getParent() instanceof FrameLayout) ((FrameLayout)guide.getParent()).removeView(guide);
            guide.destroy();
        }
        super.onDestroy();
    }
}
