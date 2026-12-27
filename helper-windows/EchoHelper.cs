// Helper de Windows del Echo Chamber.
//
// Corre como servicio de Windows con privilegios de LocalSystem y hace dos cosas:
//
//  1. Instala un hook de teclado de bajo nivel que se traga las combinaciones
//     con las que el alumno podria salirse del chamber:
//        - alt + tab        (cambiar de ventana)
//        - alt + shift + tab
//        - alt + F4         (cerrar la ventana)
//        - ctrl + shift + esc (Administrador de tareas)
//        - la tecla Windows
//     y le avisa a la app de Electron, que lo reporta como actividad sospechosa.
//
//  2. No se puede interceptar ctrl + alt + del: es una "secure attention sequence"
//     de Windows y solo el sistema la puede bloquear. Eso lo resuelve la
//     politica DisableCAD, que aplica el instalador (ver instalar.ps1).
//
// El servicio habla con la app por un named pipe (\\.\pipe\echo-chamber) y le
// manda una linea JSON por cada intento.
//
// Ver docs/architecture/006_jerarquia_de_privilegios.md y la spec 001.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.ServiceProcess;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace EchoChamber
{
    [StructLayout(LayoutKind.Sequential)]
    struct KBDLLHOOKSTRUCT
    {
        public uint vkCode;
        public uint scanCode;
        public uint flags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MSG
    {
        public IntPtr hwnd;
        public uint message;
        public IntPtr wParam;
        public IntPtr lParam;
        public uint time;
        public int x;
        public int y;
    }

    /// <summary>
    /// Servicio que vigila el teclado y avisa a la app de los intentos de salida.
    /// </summary>
    public class EchoHelper : ServiceBase
    {
        private const string PipeName = "echo-chamber";
        private const int WH_KEYBOARD_LL = 13;
        private const int WM_KEYDOWN = 0x0100;
        private const int WM_SYSKEYDOWN = 0x0104;
        private const int WM_KEYUP = 0x0101;
        private const int WM_SYSKEYUP = 0x0105;

        // Codigos de tecla virtual de Windows.
        private const int VK_SHIFT = 0x10, VK_CONTROL = 0x11, VK_MENU = 0x12, VK_PAUSE = 0x13;
        private const int VK_CAPITAL = 0x14, VK_ESCAPE = 0x1B, VK_SPACE = 0x20;
        private const int VK_LSHIFT = 0xA0, VK_RSHIFT = 0xA1, VK_LCONTROL = 0xA2, VK_RCONTROL = 0xA3;
        private const int VK_LMENU = 0xA4, VK_RMENU = 0xA5, VK_LWIN = 0x5B, VK_RWIN = 0x5C;
        private const int VK_TAB = 0x09, VK_F4 = 0x73, VK_ESC = 0x1B;

        private delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool UnhookWindowsHookEx(IntPtr hhk);

        [DllImport("user32.dll")]
        private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern IntPtr GetModuleHandle(string lpModuleName);

        [DllImport("user32.dll")]
        private static extern IntPtr GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

        [DllImport("user32.dll")]
        private static extern bool TranslateMessage(ref MSG lpMsg);

        [DllImport("user32.dll")]
        private static extern IntPtr DispatchMessage(ref MSG lpMsg);

        private IntPtr hookHandle = IntPtr.Zero;
        private readonly HashSet<int> pressed = new HashSet<int>();
        private readonly object lockObject = new object();
        private NamedPipeServerStream pipe = null;
        private Thread pipeThread = null;
        private volatile bool running = true;

        public EchoHelper()
        {
            ServiceName = "EchoChamberHelper";
        }

        protected override void OnStart(string[] args)
        {
            running = true;
            hookHandle = SetWindowsHookEx(WH_KEYBOARD_LL, HookCallback, GetModuleHandle(null), 0);
            if (hookHandle == IntPtr.Zero)
            {
                Log("ERROR: no se pudo instalar el hook de teclado.");
            }
            else
            {
                Log("Helper iniciado: hook de teclado instalado.");
            }
            pipeThread = new Thread(ServirPipe) { IsBackground = true };
            pipeThread.Start();
        }

        protected override void OnStop()
        {
            running = false;
            if (hookHandle != IntPtr.Zero)
            {
                UnhookWindowsHookEx(hookHandle);
                hookHandle = IntPtr.Zero;
            }
            try { if (pipe != null) pipe.Close(); } catch (Exception) { }
            Log("Helper detenido.");
        }

        /// <summary>
        /// Atiende el named pipe: la app se conecta y recibe los avisos.
        /// </summary>
        private void ServirPipe()
        {
            while (running)
            {
                try
                {
                    pipe = new NamedPipeServerStream(PipeName, PipeDirection.Out, 1,
                        PipeTransmissionMode.Byte, PipeOptions.Asynchronous);
                    pipe.WaitForConnection();
                    using (StreamWriter writer = new StreamWriter(pipe, new UTF8Encoding(false)))
                    {
                        writer.AutoFlush = true;
                        while (running && pipe.IsConnected)
                        {
                            string aviso = LeerAviso();
                            if (aviso == null) break;
                            writer.WriteLine(aviso);
                        }
                    }
                }
                catch (Exception e)
                {
                    Log("Error en el pipe: " + e.Message);
                    Thread.Sleep(1000);
                }
            }
        }

        private string pending = null;

        private string LeerAviso()
        {
            while (running && pipe != null && pipe.IsConnected)
            {
                lock (lockObject)
                {
                    if (pending != null)
                    {
                        string valor = pending;
                        pending = null;
                        return valor;
                    }
                }
                Thread.Sleep(50);
            }
            return null;
        }

        /// <summary>
        /// El hook de bajo nivel: decide que teclas se traga.
        /// </summary>
        private IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                int mensaje = wParam.ToInt32();
                bool abajo = mensaje == WM_KEYDOWN || mensaje == WM_SYSKEYDOWN;
                bool arriba = mensaje == WM_KEYUP || mensaje == WM_SYSKEYUP;

                if (abajo || arriba)
                {
                    KBDLLHOOKSTRUCT datos = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));
                    int vk = (int)datos.vkCode;
                    string evento = null;
                    string detalle = null;

                    lock (lockObject)
                    {
                        if (abajo) pressed.Add(vk); else pressed.Remove(vk);

                        if (abajo)
                        {
                            bool alt = pressed.Contains(VK_MENU) || pressed.Contains(VK_LMENU) || pressed.Contains(VK_RMENU);
                            bool ctrl = pressed.Contains(VK_CONTROL) || pressed.Contains(VK_LCONTROL) || pressed.Contains(VK_RCONTROL);
                            bool shift = pressed.Contains(VK_SHIFT) || pressed.Contains(VK_LSHIFT) || pressed.Contains(VK_RSHIFT);
                            bool win = pressed.Contains(VK_LWIN) || pressed.Contains(VK_RWIN);

                            if (vk == VK_TAB && alt)
                            {
                                evento = shift ? "intento_alt_shift_tab" : "intento_alt_tab";
                                detalle = shift
                                    ? "El alumno intento cambiar de ventana hacia atras."
                                    : "El alumno intento cambiar de ventana.";
                            }
                            else if (vk == VK_F4 && alt)
                            {
                                evento = "intento_cierre_app";
                                detalle = "El alumno intento cerrar el chamber.";
                            }
                            else if (vk == VK_ESCAPE && ctrl && shift)
                            {
                                evento = "intento_task_manager";
                                detalle = "El alumno intento abrir el Administrador de tareas.";
                            }
                            else if ((vk == VK_LWIN || vk == VK_RWIN) && !ctrl && !alt)
                            {
                                evento = "tecla_windows";
                                detalle = "El alumno presiono la tecla Windows.";
                            }
                        }
                    }

                    if (evento != null)
                    {
                        Reportar(evento, detalle);
                        // Tragar la tecla: no llega a ninguna aplicacion.
                        return new IntPtr(1);
                    }
                }
            }
            return CallNextHookEx(hookHandle, nCode, wParam, lParam);
        }

        private void Reportar(string evento, string detalle)
        {
            string linea = "{\"tipo\":\"evento\",\"evento\":\"" + evento + "\"," +
                          "\"severidad\":\"" + (evento == "tecla_windows" ? "sospechoso" : "critico") + "\"," +
                          "\"detalle\":\"" + detalle.Replace("\"", "'") + "\"," +
                          "\"timestamp\":\"" + DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ") + "\"}";
            lock (lockObject)
            {
                pending = linea;
            }
            Log("Intento: " + evento);
        }

        private static void Log(string mensaje)
        {
            try
            {
                using (EventLog log = new EventLog("Application"))
                {
                    log.Source = "EchoChamberHelper";
                    log.WriteEntry(mensaje, EventLogEntryType.Information);
                }
            }
            catch (Exception)
            {
                Debug.WriteLine(mensaje);
            }
        }

        /// <summary>
        /// Cuando se ejecuta como consola (para depurar) levanta el mensaje loop.
        /// </summary>
        public static void Main(string[] args)
        {
            bool consola = args.Length > 0 && args[0] == "--consola";
            if (consola)
            {
                EchoHelper servicio = new EchoHelper();
                servicio.OnStart(new string[0]);
                MessageLoop(servicio);
                servicio.OnStop();
                return;
            }
            ServiceBase.Run(new EchoHelper());
        }

        private static void MessageLoop(EchoHelper servicio)
        {
            MSG mensaje;
            while ((GetMessage(out mensaje, IntPtr.Zero, 0, 0)) > 0)
            {
                TranslateMessage(ref mensaje);
                DispatchMessage(ref mensaje);
            }
        }
    }
}
