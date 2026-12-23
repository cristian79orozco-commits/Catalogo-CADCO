import * as OV from 'online-3d-viewer';

const OCCT_BASE_URL = 'https://cdn.jsdelivr.net/npm/occt-import-js@0.0.22/dist/';

interface OcctAssets {
  jsText: string;
  wasmBuffer: ArrayBuffer;
}

interface OcctBrepFace {
  color: [number, number, number] | null;
  first: number;
  last: number;
}

interface OcctMesh {
  name?: string;
  color?: [number, number, number];
  attributes: {
    position: { array: Float32Array; itemSize?: number };
    normal?: { array: Float32Array; itemSize?: number };
    color?: { array: Float32Array; itemSize?: number };
  };
  index?: { array: Uint32Array | Uint16Array | Int32Array };
  brep_faces?: OcctBrepFace[];
}

interface OcctNode {
  name?: string;
  meshes: number[];
  children: OcctNode[];
}

interface OcctReadResult {
  success: boolean;
  root?: OcctNode;
  meshes?: OcctMesh[];
}

let cachedAssetsPromise: Promise<OcctAssets> | null = null;
let cachedWorkerUrl: string | null = null;

function getOcctFormat(fileName: string): 'step' | 'iges' | 'brep' | null {
  const clean = fileName.split('?')[0].split('#')[0];
  const ext = clean.slice(clean.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'stp' || ext === 'step') return 'step';
  if (ext === 'igs' || ext === 'iges') return 'iges';
  if (ext === 'brp' || ext === 'brep') return 'brep';
  return null;
}

async function fetchWithProgress(
  url: string,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const response = await fetch(url, {
    mode: 'cors',
    cache: 'force-cache',
    signal,
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} al descargar ${url.split('/').pop()}`);
  }

  const totalHeader = response.headers.get('Content-Length');
  const totalBytes = totalHeader ? parseInt(totalHeader, 10) || 0 : 0;

  if (!response.body || typeof response.body.getReader !== 'function') {
    const buf = await response.arrayBuffer();
    onProgress?.(100);
    return buf;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      if (totalBytes > 0) {
        onProgress?.(Math.min(99, Math.round((loaded / totalBytes) * 100)));
      }
    }
  }

  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  onProgress?.(100);
  return merged.buffer;
}

/**
 * Downloads and caches occt-import-js (.js + .wasm) on the main thread with real progress
 * so the Worker never performs cross-origin importScripts or silent CDN fetches.
 */
async function loadOcctAssets(
  onStage?: (label: string) => void,
  signal?: AbortSignal
): Promise<OcctAssets> {
  if (cachedAssetsPromise) {
    return cachedAssetsPromise;
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), 35_000);

  const promise = (async () => {
    try {
      onStage?.('Descargando motor CAD (.STEP/.IGES)…');
      const [jsRes, wasmBuffer] = await Promise.all([
        fetch(OCCT_BASE_URL + 'occt-import-js.js', {
          mode: 'cors',
          cache: 'force-cache',
          signal: controller.signal,
        }).then(async (res) => {
          if (!res.ok) {
            throw new Error(`HTTP ${res.status} al descargar occt-import-js.js`);
          }
          return res.text();
        }),
        fetchWithProgress(
          OCCT_BASE_URL + 'occt-import-js.wasm',
          (pct) => onStage?.(`Descargando motor CAD (WASM)… ${pct}%`),
          controller.signal
        ),
      ]);

      return { jsText: jsRes, wasmBuffer };
    } catch (err) {
      cachedAssetsPromise = null;
      if (signal?.aborted) {
        throw new Error('Operación cancelada por el usuario.');
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(
          'Tiempo agotado descargando el motor CAD (7.7 MB desde cdn.jsdelivr.net).'
        );
      }
      throw new Error(
        err instanceof Error
          ? `No se pudo descargar el motor CAD: ${err.message}`
          : 'No se pudo descargar el motor CAD desde cdn.jsdelivr.net.'
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  })();

  cachedAssetsPromise = promise;
  return promise;
}

/**
 * Replaces Emscripten embind's two dynamic `newFunc(Function, ...)` code generators
 * inside occt-import-js@0.0.22 with static JavaScript closures so .STEP/.IGES/.BREP
 * parsing runs cleanly under CADCO's strict CSP (NO 'unsafe-eval' required).
 */
function patchOcctForStrictCsp(jsText: string): string {
  let out = jsText;

  const craftStart = out.indexOf('function craftInvokerFunction(');
  const craftEnd = out.indexOf('var ensureOverloadTable=');
  if (craftStart === -1 || craftEnd === -1 || craftEnd <= craftStart) {
    throw new Error('No se encontró craftInvokerFunction en occt-import-js.');
  }

  const craftReplacement =
    'function craftInvokerFunction(humanName,argTypes,classType,cppInvokerFunc,cppTargetFunc){' +
    'var argCount=argTypes.length;' +
    'if(argCount<2){throwBindingError("argTypes array size mismatch! Must at least get return value and \'this\' types!");}' +
    'var isClassMethodFunc=argTypes[1]!==null&&classType!==null;' +
    'var needsDestructorStack=usesDestructorStack(argTypes);' +
    'var returns=argTypes[0].name!=="void";' +
    'var expectedArgs=argCount-2;' +
    'var retType=argTypes[0];' +
    'var classParam=argTypes[1];' +
    'var invokerFn=function(){' +
    'if(arguments.length!==expectedArgs){throwBindingError("function "+humanName+" called with "+arguments.length+" arguments, expected "+expectedArgs);}' +
    'var destructors=needsDestructorStack?[]:null;' +
    'var callArgs=[cppTargetFunc];' +
    'var thisWired=null;' +
    'if(isClassMethodFunc){thisWired=classParam["toWireType"](destructors,this);callArgs.push(thisWired);}' +
    'var wiredArgs=[];' +
    'for(var i=0;i<expectedArgs;++i){var w=argTypes[i+2]["toWireType"](destructors,arguments[i]);wiredArgs.push(w);callArgs.push(w);}' +
    'var rv=cppInvokerFunc.apply(null,callArgs);' +
    'if(needsDestructorStack){runDestructors(destructors);}' +
    'else{' +
    'if(isClassMethodFunc&&classParam.destructorFunction!==null){classParam.destructorFunction(thisWired);}' +
    'for(var j=0;j<expectedArgs;++j){if(argTypes[j+2].destructorFunction!==null){argTypes[j+2].destructorFunction(wiredArgs[j]);}}' +
    '}' +
    'if(returns){return retType["fromWireType"](rv);}' +
    '};' +
    'return createNamedFunction(humanName,invokerFn);' +
    '}';

  out = out.slice(0, craftStart) + craftReplacement + out.slice(craftEnd);

  const emvalStart = out.indexOf('var __emval_get_method_caller=');
  const emvalEnd = out.indexOf('var __emval_get_property=');
  if (emvalStart === -1 || emvalEnd === -1 || emvalEnd <= emvalStart) {
    throw new Error('No se encontró __emval_get_method_caller en occt-import-js.');
  }

  const emvalReplacement =
    'var __emval_get_method_caller=(argCount,argTypes,kind)=>{' +
    'var types=emval_lookupTypes(argCount,argTypes);' +
    'var retType=types.shift();' +
    'argCount--;' +
    'var invokerFunction=function(obj,func,destructorsRef,args){' +
    'var offset=0;' +
    'var callArgs=[];' +
    'for(var i=0;i<argCount;++i){callArgs.push(types[i].readValueFromPointer(args+offset));offset+=types[i]["argPackAdvance"];}' +
    'var rv=kind===1?Reflect.construct(func,callArgs):(kind===0?func.apply(obj,callArgs):func.apply(null,callArgs));' +
    'if(!retType.isVoid){return emval_returnValue(retType,destructorsRef,rv);}' +
    '};' +
    'var functionName="methodCaller<("+types.map(function(t){return t.name;}).join(", ")+") => "+retType.name+">";' +
    'return emval_addMethodCaller(createNamedFunction(functionName,invokerFunction));' +
    '};';

  out = out.slice(0, emvalStart) + emvalReplacement + out.slice(emvalEnd);

  // Guard the legacy non-globalThis fallback without touching Function constructor
  out = out.replace(
    'return function(){return Function}()("return this")()',
    'return self'
  );

  if (out.includes('newFunc(Function')) {
    throw new Error('Quedó una llamada dinámica a Function en occt-import-js.');
  }

  return out;
}

function getOrCreateSafeWorkerUrl(jsText: string): string {
  if (cachedWorkerUrl) return cachedWorkerUrl;
  const cspSafeJs = patchOcctForStrictCsp(jsText);
  const workerSource = `${cspSafeJs}
;
onmessage = async function (ev) {
  try {
    var msg = ev.data || {};
    if (typeof occtimportjs !== 'function') {
      postMessage({ ok: false, error: 'occtimportjs no se inicializó dentro del Worker.' });
      return;
    }
    var wasmBytes = msg.wasmBinary instanceof Uint8Array
      ? msg.wasmBinary
      : new Uint8Array(msg.wasmBinary);
    var occt = await occtimportjs({
      wasmBinary: wasmBytes,
      locateFile: function (path) { return path; }
    });
    var result = occt.ReadFile(msg.format, msg.buffer, msg.params);
    postMessage({ ok: true, result: result });
  } catch (err) {
    postMessage({
      ok: false,
      error: (err && err.message) ? String(err.message) : String(err)
    });
  }
};
`;
  const blob = new Blob([workerSource], { type: 'text/javascript' });
  cachedWorkerUrl = URL.createObjectURL(blob);
  return cachedWorkerUrl;
}

function buildOvModelFromOcctResult(result: OcctReadResult): OV.Model {
  const model = new OV.Model();
  model.SetUnit(OV.Unit.Millimeter);

  const colorToMaterial = new OV.ColorToMaterialConverter(model);
  const rootNode = model.GetRootNode();
  const meshes = result.meshes ?? [];

  const importNode = (occtNode: OcctNode, parentNode: OV.Node) => {
    for (const nodeMeshIndex of occtNode.meshes ?? []) {
      const occtMesh = meshes[nodeMeshIndex];
      if (!occtMesh) continue;

      let materialIndex: number | null = null;
      if (occtMesh.color && occtMesh.color.length >= 3) {
        const c = OV.RGBColorFromFloatComponents(
          occtMesh.color[0],
          occtMesh.color[1],
          occtMesh.color[2]
        );
        materialIndex = colorToMaterial.GetMaterialIndex(c.r, c.g, c.b, null);
      }

      const mesh = OV.ConvertThreeGeometryToMesh(
        occtMesh as unknown as Parameters<typeof OV.ConvertThreeGeometryToMesh>[0],
        materialIndex,
        null
      );
      if (occtMesh.name) {
        mesh.SetName(occtMesh.name);
      }

      if (Array.isArray(occtMesh.brep_faces)) {
        for (const brepFace of occtMesh.brep_faces) {
          if (!brepFace.color || brepFace.color.length < 3) continue;
          const fc = OV.RGBColorFromFloatComponents(
            brepFace.color[0],
            brepFace.color[1],
            brepFace.color[2]
          );
          const faceMatIdx = colorToMaterial.GetMaterialIndex(fc.r, fc.g, fc.b, null);
          for (let i = brepFace.first; i <= brepFace.last; i++) {
            const tri = mesh.GetTriangle(i);
            tri.SetMaterial(faceMatIdx);
          }
        }
      }

      const meshIndex = model.AddMesh(mesh);
      parentNode.AddMeshIndex(meshIndex);
    }

    for (const childOcctNode of occtNode.children ?? []) {
      const childNode = new OV.Node();
      if (childOcctNode.name) {
        childNode.SetName(childOcctNode.name);
      }
      parentNode.AddChildNode(childNode);
      importNode(childOcctNode, childNode);
    }
  };

  if (result.root) {
    importNode(result.root, rootNode);
  }

  OV.FinalizeModel(model, {
    defaultLineMaterialColor: new OV.RGBColor(51, 65, 85),
    defaultMaterialColor: new OV.RGBColor(196, 203, 212),
  });

  return model;
}

/**
 * Parses a .STEP / .STP / .IGES / .IGS / .BREP buffer via a self-contained Web Worker
 * (no cross-origin importScripts, explicit try/catch inside Worker, real timeout + terminate)
 * and returns a ready-to-use OV.Model.
 */
export async function parseOcctBufferToOvModel(
  buffer: ArrayBuffer,
  fileName: string,
  onStage?: (label: string) => void,
  options?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<OV.Model> {
  const format = getOcctFormat(fileName);
  if (!format) {
    throw new Error(`Formato no soportado por el motor OCCT: ${fileName}`);
  }

  const signal = options?.signal;
  const timeoutMs = options?.timeoutMs ?? 45_000;

  const assets = await loadOcctAssets(onStage, signal);
  if (signal?.aborted) {
    throw new Error('Operación cancelada por el usuario.');
  }

  onStage?.('Procesando sólidos y generando malla 3D…');
  const workerUrl = getOrCreateSafeWorkerUrl(assets.jsText);
  const worker = new Worker(workerUrl);

  const readResult = await new Promise<OcctReadResult>((resolve, reject) => {
    let settled = false;

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      try {
        worker.terminate();
      } catch {
        // Ignore termination errors
      }
      fn();
    };

    const onAbort = () => finish(() => reject(new Error('Operación cancelada por el usuario.')));

    const timer = setTimeout(() => {
      finish(() =>
        reject(
          new Error(
            'El Worker WASM tardó más de 45 s procesando la geometría. Exporta la pieza como .GLB o .STL si es un ensamble muy pesado.'
          )
        )
      );
    }, timeoutMs);

    signal?.addEventListener('abort', onAbort, { once: true });

    worker.addEventListener('message', (ev: MessageEvent<{ ok?: boolean; result?: OcctReadResult; error?: string }>) => {
      const data = ev.data;
      if (!data || !data.ok) {
        finish(() =>
          reject(
            new Error(
              data?.error
                ? `Error del motor CAD (WASM): ${data.error}`
                : 'El motor CAD no devolvió un resultado válido.'
            )
          )
        );
        return;
      }
      if (!data.result?.success) {
        finish(() => reject(new Error('OpenCASCADE no pudo leer la geometría de este archivo CAD.')));
        return;
      }
      finish(() => resolve(data.result!));
    });

    worker.addEventListener('error', (ev: ErrorEvent) => {
      const detail = ev.message ? `: ${ev.message}` : ' (posible bloqueo de CSP o navegador).';
      finish(() => reject(new Error(`Fallo al ejecutar el Worker CAD${detail}`)));
    });

    worker.addEventListener('messageerror', () => {
      finish(() => reject(new Error('No se pudo deserializar la respuesta del motor CAD.')));
    });

    // Clone buffers so cached WASM and caller buffer are never detached
    const wasmCopy = assets.wasmBuffer.slice(0);
    const fileCopy = new Uint8Array(buffer.slice(0));

    try {
      worker.postMessage(
        {
          format,
          wasmBinary: wasmCopy,
          buffer: fileCopy,
          params: {
            linearUnit: 'millimeter',
            linearDeflectionType: 'bounding_box_ratio',
            linearDeflection: 0.001,
            angularDeflection: 0.5,
          },
        },
        [wasmCopy, fileCopy.buffer]
      );
    } catch (err) {
      finish(() =>
        reject(
          new Error(
            err instanceof Error
              ? `No se pudo enviar el archivo al Worker CAD: ${err.message}`
              : 'No se pudo enviar el archivo al Worker CAD.'
          )
        )
      );
    }
  });

  onStage?.('Construyendo geometría 3D…');
  const model = buildOvModelFromOcctResult(readResult);
  if (OV.IsModelEmpty(model)) {
    throw new Error('El archivo CAD no contiene mallas o sólidos visibles.');
  }
  return model;
}
