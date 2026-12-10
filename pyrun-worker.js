// Executa o Python do aluno NO NAVEGADOR (Pyodide), fora da tela principal. Usado quando o servidor responde
// "need_runs" (DIAG_RUNNER_CLIENT=1, pacote portátil). Os arquivos do Pyodide ficam em ./pyodide/ (servidos pelo
// próprio servidor da aula: funciona sem internet). A tela principal mata este worker se o programa não termina.
const HARNESS = `
import sys, io, builtins, traceback

class _Flood(BaseException):
    pass

class _Cap(io.StringIO):
    def write(self, s):
        if self.tell() > 60000:
            raise _Flood()
        return super().write(s)

def _run(code, stdin, echo):
    out, err, sin = _Cap(), io.StringIO(), io.StringIO(stdin)
    def _input(prompt=""):
        line = sin.readline()
        if not line:
            raise EOFError("EOF when reading a line")
        value = line[:-1] if line.endswith("\\n") else line
        if echo:
            print(f"{prompt}{value}")
        return value
    old = (sys.stdout, sys.stderr, builtins.input)
    sys.stdout, sys.stderr, builtins.input = out, err, _input
    flood = False
    try:
        try:
            compiled = compile(code, "<seu código>", "exec")
        except SyntaxError as e:
            print(f"Erro de sintaxe na linha {e.lineno}: {e.msg}", file=err)
        else:
            try:
                exec(compiled, {"__name__": "__main__", "__builtins__": builtins})
            except SystemExit:
                pass
            except _Flood:
                flood = True
            except BaseException as e:
                tb = traceback.extract_tb(e.__traceback__)
                line = next((f.lineno for f in reversed(tb) if f.filename == "<seu código>"), None)
                where = f" (linha {line})" if line else ""
                print(f"{type(e).__name__}{where}: {e}", file=err)
    finally:
        sys.stdout, sys.stderr, builtins.input = old
    return [out.getvalue()[:20000], err.getvalue().strip()[-600:], flood]
`;

let run = null;
const ready = (async () => {
  importScripts(new URL("pyodide/pyodide.js", self.location.href).href);
  const py = await loadPyodide({ indexURL: new URL("pyodide/", self.location.href).href });
  py.runPython(HARNESS);
  run = py.globals.get("_run");
})();

self.onmessage = async (e) => {
  const { id, code, stdin, echo } = e.data;
  try {
    await ready;
    const r = run(code, stdin, echo);
    const [stdout, error, flood] = r.toJs();
    r.destroy();
    postMessage({ id, stdout, error: error || null, flood });
  } catch (err) {
    postMessage({ id, stdout: "", error: "Não consegui rodar o Python neste navegador: " + (err && err.message || err), flood: false });
  }
};
ready.then(() => postMessage({ ready: true }), (err) => postMessage({ ready: false, error: String(err && err.message || err) }));
