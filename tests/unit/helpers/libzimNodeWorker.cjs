/* global __dirname, __filename */
'use strict';

const { Worker, MessageChannel, isMainThread, parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');

function runWorker () {
    const Module = require('module');
    const listeners = [];
    globalThis.self = globalThis;
    self.addEventListener = function (type, listener) {
        if (type === 'message') listeners.push(listener);
    };
    parentPort.on('message', function (payload) {
        const data = payload.data;
        const port = payload.port;
        try {
            listeners.forEach(function (listener) {
                listener({ data: data, ports: [port] });
            });
        } catch (err) {
            port.postMessage({ uncaughtError: String(err && err.message || err) });
        }
    });
    const script = workerData.script;
    const scriptModule = new Module(script, module);
    scriptModule.filename = script;
    scriptModule._compile(fs.readFileSync(script, 'utf8'), script);
}

function createLibzimNodeWorker (zimPath) {
    const script = path.resolve(__dirname, '../../../www/js/lib/libzim-wasm.js');
    const resolvedZim = path.resolve(zimPath);
    const worker = new Worker(__filename, { workerData: { script: script } });

    function call (message) {
        return new Promise(function (resolve, reject) {
            const channel = new MessageChannel();
            channel.port1.once('message', function (reply) {
                channel.port1.close();
                if (reply && reply.uncaughtError) {
                    const err = new Error(reply.uncaughtError);
                    err.code = 'WORKER_ERROR';
                    reject(err);
                } else {
                    resolve(reply);
                }
            });
            worker.postMessage({ data: message, port: channel.port2 }, [channel.port2]);
        });
    }

    const ready = call({
        action: 'init',
        files: [{ name: path.basename(resolvedZim), path: resolvedZim, readMode: 'electron' }]
    });

    return {
        ready: ready,
        call: function (message) {
            return ready.then(function () { return call(message); });
        },
        terminate: function () {
            return worker.terminate();
        }
    };
}

if (!isMainThread) runWorker();

module.exports = {
    createLibzimNodeWorker: createLibzimNodeWorker
};
