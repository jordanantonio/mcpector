#!/usr/bin/env node
import { DemoMcpServer } from './demoServer.js';

const server = new DemoMcpServer();
server.runStdio();
