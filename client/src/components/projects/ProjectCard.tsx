import { useNavigate } from 'react-router-dom';

interface Project {
    id: string;
    name: string;
    createdAt: string;
    creator: {
        name: string;
        email: string;
    };
}

interface ProjectCardProps {
    project: Project;
}

const ProjectCard = ({ project }: ProjectCardProps) => {
    const navigate = useNavigate();

    const handleClick = () => {
        navigate(`/projects/${project.id}`);
    };

    const formatDate = (dateString: string) => {
        const date = new Date(dateString);
        return date.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
        });
    };

    return (
        <div
            onClick={handleClick}
            className="card card-hover p-6 cursor-pointer group"
        >
            {/* Project Icon/Header */}
            <div className="flex items-start justify-between mb-4">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center shadow-lg shadow-blue-500/25 group-hover:scale-110 transition-transform duration-300">
                    <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                    </svg>
                </div>
                <div className="opacity-0 group-hover:opacity-100 transition-opacity">
                    <svg className="w-5 h-5 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                </div>
            </div>

            {/* Project Name */}
            <h3 className="text-xl font-bold text-white mb-4 group-hover:text-blue-400 transition-colors duration-200">
                {project.name}
            </h3>

            {/* Project Info */}
            <div className="space-y-3 text-sm">
                <div className="flex items-center gap-3 text-gray-400">
                    <div className="w-8 h-8 rounded-lg bg-slate-700/50 flex items-center justify-center">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                        </svg>
                    </div>
                    <div>
                        <span className="text-gray-500 text-xs">Created by</span>
                        <p className="text-gray-300 font-medium">{project.creator.name}</p>
                    </div>
                </div>

                <div className="flex items-center gap-3 text-gray-400">
                    <div className="w-8 h-8 rounded-lg bg-slate-700/50 flex items-center justify-center">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                    </div>
                    <div>
                        <span className="text-gray-500 text-xs">Created on</span>
                        <p className="text-gray-300 font-medium">{formatDate(project.createdAt)}</p>
                    </div>
                </div>
            </div>

            {/* View Project Link */}
            <div className="mt-6 pt-4 border-t border-slate-700/50 group-hover:border-blue-500/30 transition-colors">
                <span className="text-sm text-blue-400 group-hover:text-blue-300 font-medium flex items-center gap-2">
                    View Project
                    <svg className="w-4 h-4 transform group-hover:translate-x-1 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                </span>
            </div>
        </div>
    );
};

export default ProjectCard;
