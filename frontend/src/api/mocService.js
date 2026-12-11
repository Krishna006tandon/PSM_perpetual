import axios from 'axios';
import { getApiUrl } from '../utils/apiConfig';

const API_BASE_URL = `${getApiUrl()}/api`;

const TEN_GB_BYTES = 10 * 1024 * 1024 * 1024;

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  maxContentLength: TEN_GB_BYTES,
  maxBodyLength: TEN_GB_BYTES,
  timeout: 0,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Automatically inject JWT bearer token from localStorage
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

export const mocService = {
  // --- MOC Tickets ---
  getAllMOCs: async (orgNumber) => {
    const url = orgNumber ? `/mocs?orgNumber=${encodeURIComponent(orgNumber)}` : '/mocs';
    const response = await apiClient.get(url);
    return response.data;
  },

  getMOCById: async (id) => {
    const response = await apiClient.get(`/mocs/${id}`);
    return response.data;
  },

  createMOC: async (data) => {
    const response = await apiClient.post('/mocs', data);
    return response.data;
  },

  advanceStage: async (id, data) => {
    const response = await apiClient.patch(`/mocs/${id}/advance`, data);
    return response.data;
  },

  rejectMOC: async (id, data) => {
    const response = await apiClient.patch(`/mocs/${id}/reject`, data);
    return response.data;
  },

  unrejectMOC: async (id, data) => {
    const response = await apiClient.patch(`/mocs/${id}/unreject`, data);
    return response.data;
  },

  addQuery: async (id, data) => {
    const response = await apiClient.patch(`/mocs/${id}/query`, data);
    return response.data;
  },

  resolveQuery: async (id, data) => {
    const response = await apiClient.patch(`/mocs/${id}/resolve-query`, data);
    return response.data;
  },

  submitChecklist: async (id, data) => {
    const response = await apiClient.patch(`/mocs/${id}/checklist`, data);
    return response.data;
  },

  submitCostEstimation: async (id, data) => {
    const response = await apiClient.patch(`/mocs/${id}/cost`, data);
    return response.data;
  },

  submitSecondaryApproval: async (id, data) => {
    const response = await apiClient.patch(`/mocs/${id}/secondary-approval`, data);
    return response.data;
  },

  assignPM: async (id, data) => {
    const response = await apiClient.patch(`/mocs/${id}/assign-pm`, data);
    return response.data;
  },

  closeMOC: async (id, data) => {
    const response = await apiClient.patch(`/mocs/${id}/close`, data);
    return response.data;
  },

  archiveMOC: async (id, data) => {
    const response = await apiClient.patch(`/mocs/${id}/archive`, data);
    return response.data;
  },

  unarchiveMOC: async (id, data) => {
    const response = await apiClient.patch(`/mocs/${id}/unarchive`, data);
    return response.data;
  },

  deleteMOC: async (id) => {
    const response = await apiClient.delete(`/mocs/${id}`);
    return response.data;
  },

  // --- Attachments / Documents (P&IDs, Datasheets, HAZOP reviews) ---
  uploadAttachment: async (id, formData) => {
    const response = await apiClient.post(`/mocs/${id}/attachments`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  },

  deleteAttachment: async (id, attachmentId) => {
    const response = await apiClient.delete(`/mocs/${id}/attachments/${attachmentId}`);
    return response.data;
  },

  // --- Checklist Templates (Dynamic Builder) ---
  getAllTemplates: async () => {
    const response = await apiClient.get('/checklist-templates');
    return response.data;
  },

  getTemplateByDept: async (deptId) => {
    const response = await apiClient.get(`/checklist-templates/${deptId}`);
    return response.data;
  },

  upsertTemplate: async (deptId, data) => {
    const response = await apiClient.put(`/checklist-templates/${deptId}`, data);
    return response.data;
  },

  addQuestion: async (deptId, data) => {
    const response = await apiClient.post(`/checklist-templates/${deptId}/questions`, data);
    return response.data;
  },

  removeQuestion: async (deptId, index) => {
    const response = await apiClient.delete(`/checklist-templates/${deptId}/questions/${index}`);
    return response.data;
  }
};
