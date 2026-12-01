/* motus · Nodes: the engine (core/, nodes/: ui/engine_core.js) handed to the page's scripts, which are not
   modules. nodes.html loads this first; ui/graph.js solves with it: on the page's own thread while a solve is
   shorter than a frame, in the worker of core/worker.js when it is longer. */
import { engine } from "./engine_core.js";
/* Live's own drawing parts, for the view (ui/view.js): imported, not changed. */
import * as THREE from "three";
import { Segs, lineMaterial, dotTexture } from "../../live/lines.js";
import { makeGround } from "../../live/scene.js";
import { prepareScene, rampColor, RAMP, setRampMap, GRADIENTS } from "../../live/projection.js";
import { ContextView, parseContext } from "../../live/context.js";
import { makeFx } from "../../live/filmfx.js";

window.MotusEngine = { ...engine,
  live: { THREE, Segs, lineMaterial, dotTexture, makeGround, prepareScene, rampColor, RAMP, setRampMap, GRADIENTS, ContextView, parseContext, makeFx } };
