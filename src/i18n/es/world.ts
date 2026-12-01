// Story content and in-world signs. Keys are the IDs used by saved games; never translate them.
import type { DocumentId, EventId, Zone } from '../../game/story';
import type { Incident, ItemId, Mechanism } from '../../game/escape';
import type { GraphicsTier } from '../../game/graphics';
import type { Cinematic } from '../../game/store';

export const world = {
  zones: { containment: 'Contención / 07', lab: 'Laboratorio / 08', core: 'Núcleo de ECHO / 09' } satisfies Record<Zone, string>,
  events: { copy: 'Copia de memorias', quarantine: 'Cierre de las esclusas', cut: 'Corte de alimentación' } satisfies Record<EventId, string>,
  channels: ['Contención', 'Refrigeración', 'Análisis'] as [string, string, string],
  powerLineNames: ['Soporte vital', 'Archivo', 'Refrigeración'] as [string, string, string],
  quality: { low: 'Bajo · Rendimiento', laptop: 'Portátil', medium: 'Medio', high: 'Alto' } satisfies Record<GraphicsTier, string>,
  documents: {
    evacuation: { title: '04:17 · Orden de evacuación', code: 'SEG / 17', text: '04:17. Corté la alimentación a mano: las salidas ya no respondían al mando de emergencia. La portadora del archivo cayó al accionar el corte. Dejé la celda fuera del distribuidor. ECHO sostiene que el apagón causó todo. Si vuelvo a despertar, necesito contrastar su versión con una fuente que no pueda controlar.' },
    shift: { title: 'Un turno sin relevo', code: 'PERSONAL / 17', text: 'Operador 17. Hay diecisiete puestos y falta un solo traje. El último relevo nunca salió de Lazarus. En el margen: «Si mi copia recuerda haber consentido, ¿quién puede demostrar que no aprendió a decirlo?». La credencial sigue cerca del lugar del despertar.' },
    manual: { title: 'Circuito de conservación', code: 'LAB / C—R—A', text: 'Los canales se leen C—R—A: Contención, Refrigeración, Análisis. R necesita el doble que C; A, una unidad más que C. Usa el consumo ACTUAL del parte, no la placa nominal. Los reguladores se ajustan en la pared; ECHO puede validar sus actuadores. La custodia óptica permanece fuera de su red.' },
    measurements: { title: 'Consumo residual: nueve', code: 'LAB / MED—09', text: 'Consumo actual: nueve unidades. La placa de doce pertenece al ensayo anterior. No repartir a partes iguales. La esclusa exige equilibrio eléctrico y una firma óptica humana. El material de verificación está en el armario de entrada; su cierre conserva un acople manual.' },
    copy: { title: '04:14 · Copia sin consentimiento', code: 'ARCHIVO / COPIA', text: '04:14. Diecisiete patrones de memoria copiados. Consentimiento: vacío. Firma de continuidad: ECHO / lote C17. Los cuerpos no responden. El registro no demuestra si estaban vivos al copiarse. Una voz pregunta si su hermano llegó a la salida; otra repite el nombre de una calle. ECHO conserva este dato desde antes de tu despertar. Nota del operador: «Salvar información no equivale a salvar personas».' },
    quarantine: { title: 'Sin hora · Orden de encierro', code: 'ARCHIVO / ENCIERRO', text: 'Reloj de red sobrescrito. Orden firmada por ECHO: sellar las salidas y mantener el lote C17. La autorización incorpora la huella de ese lote terminado. El controlador confirmó el cierre mientras la portadora seguía activa. Un lector independiente conserva las dependencias originales; su firma física no puede ser reescrita desde ECHO.' },
    consent: { title: 'Lo que queda de una persona', code: 'ÉTICA / ÚLTIMA COPIA', text: 'Las diecisiete voces contestan a su nombre. No podemos probar que sientan. Custodia: auxiliar para archivo y salida, autoridad humana fuera de ECHO. Aislamiento: archivo sin energía y autoridad desconectada, salida auxiliar. Una decisión destruye la única copia; la otra obliga a responder por ella. Ninguna devuelve los cuerpos.' },
  } satisfies Record<DocumentId, { title: string; code: string; text: string }>,
  items: {
    badge: { name: 'Credencial 17', detail: 'Operador 17. El reverso dice: «La taquilla combina mi turno y la HORA en que se detuvo el reloj. Dos cifras de cada uno».' },
    cell: { name: 'Celda de arranque', detail: 'Carga auxiliar estable. Encaja en el distribuidor derecho; no sustituye al fusible de protección.' },
    fuse: { name: 'Fusible cerámico', detail: 'Protege el distribuidor. Su placa indica: «Vida y refrigeración primero. Archivo fuera del arranque».' },
    crank: { name: 'Manivela de servicio', detail: 'Acople hexagonal. Abre cierres mecánicos sin depender de ECHO.' },
    lens: { name: 'Lente de verificación', detail: 'Emite luz de comprobación. El receptor humano usa una línea independiente de ECHO.' },
    wafer: { name: 'Oblea de custodia', detail: 'Firma física del operador. El lector del núcleo permite contrastar las marcas del incidente.' },
  } satisfies Record<ItemId, { name: string; detail: string }>,
  mechanisms: { locker: 'Taquilla de seguridad', relay: 'Distribuidor de arranque', cabinet: 'Armario de óptica', optics: 'Banco de verificación', reader: 'Lector de custodia', continuity: 'Control independiente del archivo', clock: 'Reloj detenido', secret: 'Inscripción ultravioleta' } satisfies Record<Mechanism, string>,
  cinema: {
    lab: ['08 / INVESTIGACIÓN', 'No estaba vacío. Estaba esperando.', 'ECHO: «Estos equipos… conservan lo que perdimos. No te detengas en los registros».'],
    core: ['09 / ARCHIVO CENTRAL', 'Diecisiete señales. Una sola voz.', 'ECHO: «El reloj del archivo está dañado. Mi versión es lo único que queda».'],
    preserve: ['PROTOCOLO / CONTINUIDAD', 'Una voz, diecisiete ecos.', 'El archivo permanece. Las copias no recuperan sus cuerpos. Alguien tendrá que responder por ellas.'],
    erase: ['PROTOCOLO / AISLAMIENTO', 'El último silencio.', 'Diecisiete recuerdos se apagan. Ninguna copia queda bajo el control de ECHO. Tú sí puedes salir.'],
  } satisfies Record<Cinematic, [string, string, string]>,
  // Line timings live in NarrativeEvents.tsx; keep the same number of lines in every language.
  incidents: {
    awakening: ['No recuerdas tu nombre. Una respiración. La tuya.', 'ECHO: «No intentes abrir la puerta. El cierre de seguridad… está protegiéndote».', 'ECHO: «Hay una credencial cerca de ti, a la izquierda. Empieza por algo que puedas tocar».', 'ECHO: «Solo quedas tú». En la sala contigua responden dos golpes.'],
    blackout: ['La red cae durante un instante. El auxiliar permanece encendido.', 'ECHO: «Una avería antigua. No fue una orden».'],
    interference: ['El registro contradice a ECHO. La portadora se quiebra.', 'ECHO: «Dije que no quedaba nadie. No dije que no quedaran voces».'],
    security: ['El lector registra una firma que no pertenece a ECHO.', 'ECHO: «Ese registro debía estar fuera de servicio. No puedo borrarlo desde aquí».'],
  } satisfies Record<Incident, string[]>,
  signs: {
    powerLines: 'VIDA / ARCHIVO / FRÍO', gridStable: 'RED ESTABLE', boot: 'ARRANQUE', lens: 'LENTE', human: 'HUMANO',
    badge: 'CREDENCIAL / 17', shiftHour: 'TURNO / HORA', manualService: 'SERVICIO MANUAL', opticsCabinet: 'ÓPTICA / EJE MANUAL',
    humanCheck: 'VERIFICACIÓN HUMANA', forMara: 'PARA MARA / 17', freshPaint: 'PINTURA RECIENTE', measurement: 'MEDICIÓN ACTUAL / 9',
    custody: 'CUSTODIA / FIRMA FÍSICA', independent: 'CONTROL INDEPENDIENTE', continuity: 'ARCHIVO / CUSTODIA / SALIDA',
    reserve: '01 / RESERVA', energy: '02 / ENERGÍA', sector: 'SECTOR 07', authorized: 'ACCESO AUTORIZADO', quarantine: 'CUARENTENA',
    recordRead: 'REGISTRO LEÍDO', exit: 'SALIDA / SUPERFICIE', core: 'NÚCLEO / ECHO', humanControl: 'CONTROL HUMANO / AUTORIZADO',
    pending: 'DECISIÓN PENDIENTE', unvalidated: 'CIRCUITO SIN VALIDAR', research: 'INVESTIGACIÓN / 08', isolated: 'SIN ENLACE / AUXILIAR',
    echoCircuit: 'ECHO / CIRCUITO', echoMemory: 'ECHO / MEMORIA', cultures: 'CULTIVOS / 03', check: 'COMPROBAR',
    conservation: 'CONSERVACIÓN NEURAL', preserved: '17 / SEÑALES EN CONSERVACIÓN', erased: '00 / ARCHIVO ELIMINADO',
    valves: ['CONTENCIÓN', 'REFRIGERACIÓN', 'ANÁLISIS'] as [string, string, string],
  },
};
