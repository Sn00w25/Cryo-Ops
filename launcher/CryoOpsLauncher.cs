using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace CryoOps
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            bool createdNew;
            using (Mutex mutex = new Mutex(true, "Local\\CryoOps_SingleInstance_Mutex", out createdNew))
            {
                if (!createdNew)
                {
                    TrayApplicationContext.OpenDashboardInBrowser();
                    return;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new TrayApplicationContext());
            }
        }
    }

    internal sealed class TrayApplicationContext : ApplicationContext
    {
        private const string DashboardUrl = "http://127.0.0.1:3000";
        private const string ReadyCheckUrl = "http://127.0.0.1:3000/api/update/status";
        private const string ShutdownUrl = "http://127.0.0.1:3000/api/app/shutdown";
        private const int UpdateRestartExitCode = 42;

        private readonly string exeDir;
        private readonly string nodeExePath;
        private readonly Control uiInvoker;
        private readonly NotifyIcon trayIcon;
        private readonly ContextMenuStrip trayMenu;
        private readonly object processLock = new object();

        private Process serverProcess;
        private volatile bool shutdownRequested;
        private volatile bool isDisposed;

        public TrayApplicationContext()
        {
            exeDir = Path.GetDirectoryName(Application.ExecutablePath);
            nodeExePath = Path.Combine(exeDir, "runtime", "node.exe");
            uiInvoker = new Control();
            IntPtr handle = uiInvoker.Handle;
            if (handle == IntPtr.Zero)
            {
                // Forces handle creation on UI thread for thread-safe BeginInvoke
            }

            if (!File.Exists(nodeExePath))
            {
                MessageBox.Show(
                    "Die Datei runtime\\node.exe wurde nicht gefunden.\n\nBitte entpacke das vollständige Cryo-Ops-Windows-Portable.zip in einen Ordner und starte Cryo Ops.exe erneut.",
                    "Cryo Ops – Startfehler",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                Environment.Exit(1);
                return;
            }

            trayMenu = new ContextMenuStrip();

            ToolStripMenuItem openItem = new ToolStripMenuItem("Cryo Ops öffnen");
            openItem.Font = new Font(openItem.Font, FontStyle.Bold);
            openItem.Click += OnOpenDashboardClick;

            ToolStripMenuItem folderItem = new ToolStripMenuItem("Daten-Ordner öffnen");
            folderItem.Click += OnOpenFolderClick;

            ToolStripMenuItem exitItem = new ToolStripMenuItem("Cryo Ops beenden");
            exitItem.Click += OnExitClick;

            trayMenu.Items.Add(openItem);
            trayMenu.Items.Add(folderItem);
            trayMenu.Items.Add(new ToolStripSeparator());
            trayMenu.Items.Add(exitItem);

            Icon appIcon = null;
            try
            {
                appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch
            {
                appIcon = null;
            }

            trayIcon = new NotifyIcon();
            trayIcon.Icon = appIcon != null ? appIcon : SystemIcons.Application;
            trayIcon.Text = "Cryo Ops (127.0.0.1:3000)";
            trayIcon.ContextMenuStrip = trayMenu;
            trayIcon.Visible = true;
            trayIcon.DoubleClick += OnOpenDashboardClick;

            Thread worker = new Thread(ServerLoop);
            worker.IsBackground = true;
            worker.Start();
        }

        public static void OpenDashboardInBrowser()
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(DashboardUrl);
                psi.UseShellExecute = true;
                Process.Start(psi);
            }
            catch
            {
                // Ignore browser launch errors
            }
        }

        private void OnOpenDashboardClick(object sender, EventArgs e)
        {
            OpenDashboardInBrowser();
        }

        private void OnOpenFolderClick(object sender, EventArgs e)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo("explorer.exe", "\"" + exeDir + "\"");
                psi.UseShellExecute = true;
                Process.Start(psi);
            }
            catch
            {
                // Ignore explorer launch errors
            }
        }

        private void OnExitClick(object sender, EventArgs e)
        {
            RequestShutdown();
        }

        private void RequestShutdown()
        {
            if (shutdownRequested)
            {
                return;
            }
            shutdownRequested = true;

            Thread stopper = new Thread(StopServerAndExit);
            stopper.IsBackground = true;
            stopper.Start();
        }

        private void StopServerAndExit()
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(ShutdownUrl);
                req.Method = "POST";
                req.Timeout = 2000;
                req.ContentLength = 0;
                using (WebResponse resp = req.GetResponse())
                {
                    // Clean shutdown accepted by server
                }
            }
            catch
            {
                // Server may already be stopping
            }

            Process procToWait;
            lock (processLock)
            {
                procToWait = serverProcess;
            }

            if (procToWait != null)
            {
                try
                {
                    if (!procToWait.HasExited)
                    {
                        if (!procToWait.WaitForExit(3500))
                        {
                            procToWait.Kill();
                        }
                    }
                }
                catch
                {
                    // Ignore process exit race
                }
            }

            SafeExitApplication();
        }

        private void SafeExitApplication()
        {
            if (isDisposed)
            {
                return;
            }
            isDisposed = true;

            MethodInvoker cleanup = delegate
            {
                try
                {
                    if (trayIcon != null)
                    {
                        trayIcon.Visible = false;
                        trayIcon.Dispose();
                    }
                }
                catch
                {
                    // Ignore tray cleanup errors
                }

                try
                {
                    if (trayMenu != null)
                    {
                        trayMenu.Dispose();
                    }
                }
                catch
                {
                    // Ignore menu cleanup errors
                }

                try
                {
                    if (uiInvoker != null)
                    {
                        uiInvoker.Dispose();
                    }
                }
                catch
                {
                    // Ignore invoker cleanup errors
                }

                ExitThread();
            };

            try
            {
                if (uiInvoker != null && uiInvoker.IsHandleCreated && uiInvoker.InvokeRequired)
                {
                    uiInvoker.BeginInvoke(cleanup);
                    return;
                }
            }
            catch
            {
                // Fall back to direct exit below
            }

            cleanup();
        }

        private void ServerLoop()
        {
            bool firstStart = true;

            while (!shutdownRequested)
            {
                ApplyPendingUpdateIfAny();

                string appDir = Path.Combine(exeDir, "app");
                string serverScript = Path.Combine(appDir, "server.cjs");
                if (!File.Exists(serverScript))
                {
                    MessageBox.Show(
                        "Die Datei app\\server.cjs wurde nicht gefunden.\n\nBitte entpacke Cryo-Ops-Windows-Portable.zip erneut.",
                        "Cryo Ops – Startfehler",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    SafeExitApplication();
                    return;
                }

                Queue<string> stderrTail = new Queue<string>();
                object stderrLock = new object();

                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = nodeExePath;
                psi.Arguments = "--no-warnings \"" + serverScript + "\"";
                psi.WorkingDirectory = exeDir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.RedirectStandardError = true;
                psi.RedirectStandardOutput = true;
                psi.StandardErrorEncoding = Encoding.UTF8;
                psi.StandardOutputEncoding = Encoding.UTF8;
                psi.EnvironmentVariables["CRYO_OPS_PORTABLE"] = "1";
                psi.EnvironmentVariables["CRYO_OPS_HOME"] = exeDir;
                psi.EnvironmentVariables["CRYO_OPS_APP_DIR"] = appDir;
                psi.EnvironmentVariables["NODE_ENV"] = "production";
                psi.EnvironmentVariables["PORT"] = "3000";

                Process proc = new Process();
                proc.StartInfo = psi;
                proc.OutputDataReceived += delegate(object s, DataReceivedEventArgs ev)
                {
                    // Drain stdout to prevent buffer deadlock
                };
                proc.ErrorDataReceived += delegate(object s, DataReceivedEventArgs ev)
                {
                    if (!string.IsNullOrEmpty(ev.Data))
                    {
                        lock (stderrLock)
                        {
                            if (stderrTail.Count >= 15)
                            {
                                stderrTail.Dequeue();
                            }
                            stderrTail.Enqueue(ev.Data);
                        }
                    }
                };

                try
                {
                    proc.Start();
                    proc.BeginOutputReadLine();
                    proc.BeginErrorReadLine();
                }
                catch (Exception ex)
                {
                    MessageBox.Show(
                        "Cryo Ops Server konnte nicht gestartet werden:\n\n" + ex.Message,
                        "Cryo Ops – Startfehler",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    SafeExitApplication();
                    return;
                }

                lock (processLock)
                {
                    serverProcess = proc;
                }

                if (firstStart)
                {
                    firstStart = false;
                    Thread opener = new Thread(WaitAndOpenBrowser);
                    opener.IsBackground = true;
                    opener.Start();
                }

                proc.WaitForExit();
                int exitCode = proc.ExitCode;

                lock (processLock)
                {
                    if (serverProcess == proc)
                    {
                        serverProcess = null;
                    }
                }
                proc.Dispose();

                if (shutdownRequested || exitCode == 0)
                {
                    SafeExitApplication();
                    return;
                }

                if (exitCode == UpdateRestartExitCode)
                {
                    try
                    {
                        trayIcon.ShowBalloonTip(
                            3000,
                            "Cryo Ops Update",
                            "Update wird übernommen – Cryo Ops startet neu...",
                            ToolTipIcon.Info
                        );
                    }
                    catch
                    {
                        // Ignore balloon errors
                    }
                    Thread.Sleep(1500);
                    continue;
                }

                StringBuilder errText = new StringBuilder();
                lock (stderrLock)
                {
                    foreach (string line in stderrTail)
                    {
                        errText.AppendLine(line);
                    }
                }

                string detail = errText.ToString().Trim();
                string message = "Cryo Ops wurde unerwartet beendet (Code " + exitCode + ").";
                if (!string.IsNullOrEmpty(detail))
                {
                    message += "\n\nDetails:\n" + detail;
                }

                MessageBox.Show(
                    message,
                    "Cryo Ops – Fehler",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                SafeExitApplication();
                return;
            }
        }

        private void WaitAndOpenBrowser()
        {
            for (int i = 0; i < 50 && !shutdownRequested; i++)
            {
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(ReadyCheckUrl);
                    req.Method = "GET";
                    req.Timeout = 500;
                    using (WebResponse resp = req.GetResponse())
                    {
                        OpenDashboardInBrowser();
                        return;
                    }
                }
                catch
                {
                    Thread.Sleep(200);
                }
            }

            if (!shutdownRequested)
            {
                OpenDashboardInBrowser();
            }
        }

        private void ApplyPendingUpdateIfAny()
        {
            string appDir = Path.Combine(exeDir, "app");
            string appNext = Path.Combine(exeDir, "app-next");
            string appPrev = Path.Combine(exeDir, "app-prev");
            string nextServer = Path.Combine(appNext, "server.cjs");

            if (!File.Exists(nextServer))
            {
                return;
            }

            try
            {
                if (Directory.Exists(appPrev))
                {
                    DeleteDirectoryWithRetry(appPrev);
                }
                if (Directory.Exists(appDir))
                {
                    MoveDirectoryWithRetry(appDir, appPrev);
                }
                MoveDirectoryWithRetry(appNext, appDir);
            }
            catch
            {
                // Roll back to previous working app directory if swap failed
                try
                {
                    if (!Directory.Exists(appDir) && Directory.Exists(appPrev))
                    {
                        MoveDirectoryWithRetry(appPrev, appDir);
                    }
                }
                catch
                {
                    // Ignore rollback errors
                }
            }
        }

        private static void DeleteDirectoryWithRetry(string path)
        {
            for (int attempt = 0; attempt < 5; attempt++)
            {
                try
                {
                    if (Directory.Exists(path))
                    {
                        Directory.Delete(path, true);
                    }
                    return;
                }
                catch
                {
                    if (attempt == 4) throw;
                    Thread.Sleep(400);
                }
            }
        }

        private static void MoveDirectoryWithRetry(string source, string destination)
        {
            for (int attempt = 0; attempt < 5; attempt++)
            {
                try
                {
                    Directory.Move(source, destination);
                    return;
                }
                catch
                {
                    if (attempt == 4) throw;
                    Thread.Sleep(400);
                }
            }
        }
    }
}
